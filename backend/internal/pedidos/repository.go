package pedidos

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"

	"github.com/FranMaggi73/tcg-tournament/backend/internal/models"
)

var (
	PEDIDOS_COLLECTION = "pedidos"
	PARTICIPANTES_SUB  = "participantes"
	CARTAS_SUB         = "cartas"
)

type Repository struct {
	fs *firestore.Client
}

func NewRepository(fs *firestore.Client) *Repository {
	return &Repository{fs: fs}
}

// CreatePedido crea un nuevo pedido con inviteCode único
func (r *Repository) CreatePedido(ctx context.Context, pedido *models.Pedido) error {
	pedido.ID = fmt.Sprintf("pedido_%s", time.Now().UnixNano())
	pedido.CreadoEn = time.Now()
	pedido.InviteCode = r.generateInviteCode()

	_, err := r.fs.Collection(PEDIDOS_COLLECTION).Doc(pedido.ID).Set(ctx, pedido)
	return err
}

// generateInviteCode genera un código único de 8 caracteres
func (r *Repository) generateInviteCode() string {
	return uuid.NewString()[:8]
}

// GetPedido obtiene un pedido por su ID
func (r *Repository) GetPedido(ctx context.Context, pedidoID string) (*models.Pedido, error) {
	dsnap, err := r.fs.Collection(PEDIDOS_COLLECTION).Doc(pedidoID).Get(ctx)
	if err != nil {
		return nil, err
	}

	var pedido models.Pedido
	if err := dsnap.DataTo(&pedido); err != nil {
		return nil, err
	}

	return &pedido, nil
}

// GetPedidoByInviteCode obtiene un pedido por su inviteCode
func (r *Repository) GetPedidoByInviteCode(ctx context.Context, inviteCode string) (*models.Pedido, error) {
	iter := r.fs.Collection(PEDIDOS_COLLECTION).
		Where("inviteCode", "==", inviteCode).
		Documents(ctx)

	defer iter.Stop()

	for {
		dsnap, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, err
		}
		var pedido models.Pedido
		if err := dsnap.DataTo(&pedido); err != nil {
			return nil, err
		}
		return &pedido, nil
	}

	return nil, errors.New("pedido no encontrado")
}

// UpdatePedido actualiza un pedido
func (r *Repository) UpdatePedido(ctx context.Context, pedido *models.Pedido) error {
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).Doc(pedido.ID).Set(ctx, pedido)
	return err
}

// DeletePedido elimina un pedido (y sus subcolecciones)
func (r *Repository) DeletePedido(ctx context.Context, pedidoID string) error {
	// Primero, eliminar subcolecciones
	if err := r.deleteSubcollection(ctx, PEDIDOS_COLLECTION, pedidoID, PARTICIPANTES_SUB); err != nil {
		return err
	}

	// Luego, eliminar el pedido
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).Doc(pedidoID).Delete(ctx)
	return err
}

// AddParticipante agrega un participante a un pedido
func (r *Repository) AddParticipante(ctx context.Context, pedidoID string, participante *models.Participante) error {
	// Verificar que el participante no exista ya
	iter := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Where("uid", "==", participante.UID).
		Documents(ctx)

	defer iter.Stop()

	for {
		_, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return err
		}
		return errors.New("el participante ya existe en este pedido")
	}

	participante.ID = participante.UID // Usamos el UID como ID
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(participante.ID).
		Set(ctx, participante)
	return err
}

// GetParticipantes obtiene todos los participantes de un pedido
func (r *Repository) GetParticipantes(ctx context.Context, pedidoID string) ([]*models.Participante, error) {
	iter := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Documents(ctx)

	defer iter.Stop()

	var participantes []*models.Participante
	for {
		dsnap, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, err
		}

		var p models.Participante
		if err := dsnap.DataTo(&p); err != nil {
			return nil, err
		}
		participantes = append(participantes, &p)
	}

	return participantes, nil
}

// GetParticipante obtiene un participante específico de un pedido
func (r *Repository) GetParticipante(ctx context.Context, pedidoID, uid string) (*models.Participante, error) {
	dsnap, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Get(ctx)
	if err != nil {
		return nil, err
	}

	var p models.Participante
	if err := dsnap.DataTo(&p); err != nil {
		return nil, err
	}

	return &p, nil
}

// UpdateParticipante actualiza un participante (nombre/email)
func (r *Repository) UpdateParticipante(ctx context.Context, pedidoID string, participante *models.Participante) error {
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(participante.UID).
		Set(ctx, participante)
	return err
}

// DeleteParticipante elimina un participante de un pedido
func (r *Repository) DeleteParticipante(ctx context.Context, pedidoID, uid string) error {
	// Primero, eliminar las cartas del participante
	if err := r.deleteCartasParticipante(ctx, pedidoID, uid); err != nil {
		return err
	}

	// Luego, eliminar el participante
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Delete(ctx)
	return err
}

// AddCarta agrega una carta a un participante en un pedido
func (r *Repository) AddCarta(ctx context.Context, pedidoID, uid string, carta *models.Carta) error {
	carta.ID = fmt.Sprintf("carta_%d_%s", carta.CardID, time.Now().UnixNano())
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Collection(CARTAS_SUB).
		Doc(carta.ID).
		Set(ctx, carta)
	return err
}

// UpdateCarta actualiza una carta de un participante
func (r *Repository) UpdateCarta(ctx context.Context, pedidoID, uid, cartaID string, carta *models.Carta) error {
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Collection(CARTAS_SUB).
		Doc(cartaID).
		Set(ctx, carta)
	return err
}

// DeleteCarta elimina una carta de la lista de un participante
func (r *Repository) DeleteCarta(ctx context.Context, pedidoID, uid, cartaID string) error {
	_, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Collection(CARTAS_SUB).
		Doc(cartaID).
		Delete(ctx)
	return err
}

// GetCartas obtiene todas las cartas de un participante en un pedido
func (r *Repository) GetCartas(ctx context.Context, pedidoID, uid string) ([]*models.Carta, error) {
	iter := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Collection(CARTAS_SUB).
		Documents(ctx)

	defer iter.Stop()

	var cartas []*models.Carta
	for {
		dsnap, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, err
		}

		var c models.Carta
		if err := dsnap.DataTo(&c); err != nil {
			return nil, err
		}
		cartas = append(cartas, &c)
	}

	return cartas, nil
}

// GetCarta obtiene una carta específica de un participante
func (r *Repository) GetCarta(ctx context.Context, pedidoID, uid, cartaID string) (*models.Carta, error) {
	dsnap, err := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Collection(CARTAS_SUB).
		Doc(cartaID).
		Get(ctx)
	if err != nil {
		return nil, err
	}

	var c models.Carta
	if err := dsnap.DataTo(&c); err != nil {
		return nil, err
	}

	return &c, nil
}

// GetParticipantesConCartas obtiene participantes con sus cartas para un pedido
func (r *Repository) GetParticipantesConCartas(ctx context.Context, pedidoID string) (map[string]*models.Participante, error) {
	participantes, err := r.GetParticipantes(ctx, pedidoID)
	if err != nil {
		return nil, err
	}

	result := make(map[string]*models.Participante)
	for _, p := range participantes {
		cartas, err := r.GetCartas(ctx, pedidoID, p.UID)
		if err != nil {
			return nil, err
		}
		p.Cartas = cartas
		result[p.UID] = p
	}

	return result, nil
}

// deleteSubcollection elimina todos los documentos de una subcolección
func (r *Repository) deleteSubcollection(ctx context.Context, parentCollection, parentID, subcollection string) error {
	iter := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(parentID).
		Collection(subcollection).
		Documents(ctx)

	defer iter.Stop()

	for {
		dsnap, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return err
		}
		_, err = dsnap.Ref.Delete(ctx)
		if err != nil {
			return err
		}
	}

	return nil
}

// deleteCartasParticipante elimina todas las cartas de un participante
func (r *Repository) deleteCartasParticipante(ctx context.Context, pedidoID, uid string) error {
	iter := r.fs.Collection(PEDIDOS_COLLECTION).
		Doc(pedidoID).
		Collection(PARTICIPANTES_SUB).
		Doc(uid).
		Collection(CARTAS_SUB).
		Documents(ctx)

	defer iter.Stop()

	for {
		dsnap, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return err
		}
		_, err = dsnap.Ref.Delete(ctx)
		if err != nil {
			return err
		}
	}

	return nil
}

// CalculateTotals calcula los totales para cada participante cuando se cierra el pedido
func (r *Repository) CalculateTotals(ctx context.Context, pedidoID string, costoEnvio float64) (map[string]float64, error) {
	participantes, err := r.GetParticipantes(ctx, pedidoID)
	if err != nil {
		return nil, err
	}

	if len(participantes) == 0 {
		return nil, errors.New("no hay participantes para calcular totales")
	}

	// Calcular el total de envío por participante
	costoPorParticipante := costoEnvio / float64(len(participantes))

	totales := make(map[string]float64)
	for _, p := range participantes {
		cartas, err := r.GetCartas(ctx, pedidoID, p.UID)
		if err != nil {
			return nil, err
		}

		var subtotal float64
		for _, c := range cartas {
			subtotal += c.Subtotal
		}

		total := subtotal + costoPorParticipante
		totales[p.UID] = total
	}

	return totales, nil
}