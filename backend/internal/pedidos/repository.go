package pedidos

import (
	"context"

	"cloud.google.com/go/firestore"
	"github.com/FranMaggi73/tcg-tournament/backend/internal/models"
	"google.golang.org/api/iterator"
)

type PedidosRepository struct {
	client *firestore.Client
}

func NewPedidosRepository(client *firestore.Client) *PedidosRepository {
	return &PedidosRepository{
		client: client,
	}
}

func (r *PedidosRepository) CrearPedido(ctx context.Context, p *models.Pedido) error {
	_, err := r.client.Collection("pedidos").Doc(p.ID).Set(ctx, p)
	return err
}

func (r *PedidosRepository) ObtenerPedidoPorID(ctx context.Context, id string) (*models.Pedido, error) {
	doc, err := r.client.Collection("pedidos").Doc(id).Get(ctx)
	if err != nil {
		return nil, err
	}
	var p models.Pedido
	doc.DataTo(&p)
	return &p, nil
}

func (r *PedidosRepository) ObtenerPedidoPorInviteCode(ctx context.Context, code string) (*models.Pedido, error) {
	iter := r.client.Collection("pedidos").Where("inviteCode", "==", code).Documents(ctx)
	doc, err := iter.Next()
	if err == iterator.Done {
		return nil, iterator.Done
	}
	if err != nil {
		return nil, err
	}
	var p models.Pedido
	doc.DataTo(&p)
	return &p, nil
}

func (r *PedidosRepository) ActualizarPedido(ctx context.Context, p *models.Pedido) error {
	_, err := r.client.Collection("pedidos").Doc(p.ID).Set(ctx, p)
	return err
}

func (r *PedidosRepository) ListarPedidosComoOrganizador(ctx context.Context, uid string) ([]*models.Pedido, error) {
	iter := r.client.Collection("pedidos").Where("organizadorId", "==", uid).Documents(ctx)
	var pedidos []*models.Pedido
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, err
		}
		var p models.Pedido
		doc.DataTo(&p)
		pedidos = append(pedidos, &p)
	}
	return pedidos, nil
}

func (r *PedidosRepository) ListarPedidosComoParticipante(ctx context.Context, uid string) ([]*models.Pedido, error) {
	iter := r.client.CollectionGroup("participantes").Where("uid", "==", uid).Documents(ctx)
	var pedidos []*models.Pedido
	seenIDs := make(map[string]bool)

	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, err
		}
		pedidoID := doc.Ref.Parent.Parent.ID
		if pedidoID != "" && !seenIDs[pedidoID] {
			seenIDs[pedidoID] = true
			p, err := r.ObtenerPedidoPorID(ctx, pedidoID)
			if err == nil {
				pedidos = append(pedidos, p)
			}
		}
	}
	return pedidos, nil
}

func (r *PedidosRepository) UnirseAPedido(ctx context.Context, pedidoID string, p *models.Participante) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(p.UID).Set(ctx, p)
	return err
}

func (r *PedidosRepository) ParticipanteExiste(ctx context.Context, pedidoID, uid string) (bool, error) {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).Get(ctx)
	if err != nil {
		return false, err
	}
	return true, nil
}

func (r *PedidosRepository) ObtenerParticipantes(ctx context.Context, pedidoID string) ([]*models.Participante, error) {
	iter := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Documents(ctx)
	var participantes []*models.Participante
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, err
		}
		var p models.Participante
		doc.DataTo(&p)
		participantes = append(participantes, &p)
	}
	return participantes, nil
}

func (r *PedidosRepository) AgregarCarta(ctx context.Context, pedidoID, uid string, carta *models.Carta) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Doc(carta.ID).Set(ctx, carta)
	return err
}

func (r *PedidosRepository) ObtenerCarta(ctx context.Context, pedidoID, uid, cartaID string) (*models.Carta, error) {
	doc, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Doc(cartaID).Get(ctx)
	if err != nil {
		return nil, err
	}
	var c models.Carta
	doc.DataTo(&c)
	return &c, nil
}

func (r *PedidosRepository) ActualizarCarta(ctx context.Context, pedidoID, uid string, carta *models.Carta) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Doc(carta.ID).Set(ctx, carta)
	return err
}

func (r *PedidosRepository) EliminarCarta(ctx context.Context, pedidoID, uid, cartaID string) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Doc(cartaID).Delete(ctx)
	return err
}

func (r *PedidosRepository) ObtenerCartasDeParticipante(ctx context.Context, pedidoID, uid string) ([]*models.Carta, error) {
	iter := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Documents(ctx)
	var cartas []*models.Carta
	for {
		doc, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, err
		}
		var c models.Carta
		doc.DataTo(&c)
		cartas = append(cartas, &c)
	}
	return cartas, nil
}

// EliminarPedido borra el pedido y todas sus subcolecciones (participantes + cartas).
func (r *PedidosRepository) EliminarPedido(ctx context.Context, pedidoID string) error {
	participantes, err := r.ObtenerParticipantes(ctx, pedidoID)
	if err == nil {
		for _, p := range participantes {
			cartasIter := r.client.Collection("pedidos").Doc(pedidoID).
				Collection("participantes").Doc(p.UID).
				Collection("cartas").Documents(ctx)
			for {
				cartaDoc, err := cartasIter.Next()
				if err == iterator.Done {
					break
				}
				if err != nil {
					break
				}
				cartaDoc.Ref.Delete(ctx) //nolint:errcheck
			}
			r.client.Collection("pedidos").Doc(pedidoID). //nolint:errcheck
									Collection("participantes").Doc(p.UID).Delete(ctx)
		}
	}
	_, err = r.client.Collection("pedidos").Doc(pedidoID).Delete(ctx)
	return err
}

// RemoverParticipante elimina todas las cartas de un participante y luego lo remueve del pedido.
func (r *PedidosRepository) RemoverParticipante(ctx context.Context, pedidoID, uid string) error {
	cartasIter := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Documents(ctx)

	batch := r.client.Batch()
	hasBatch := false
	for {
		cartaDoc, err := cartasIter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return err
		}
		batch.Delete(cartaDoc.Ref)
		hasBatch = true
	}

	if hasBatch {
		if _, err := batch.Commit(ctx); err != nil {
			return err
		}
	}

	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).Delete(ctx)
	return err
}

func (r *PedidosRepository) EscribirNotificacion(ctx context.Context, uid string, notif *models.NotificacionPedido) error {
	_, _, err := r.client.Collection("notificaciones_pedido").Doc(uid).
		Collection("items").Add(ctx, notif)
	return err
}

func (r *PedidosRepository) EscribirNotificaciones(ctx context.Context, notifs map[string]*models.NotificacionPedido) error {
	batch := r.client.Batch()
	for uid, notif := range notifs {
		ref := r.client.Collection("notificaciones_pedido").Doc(uid).
			Collection("items").NewDoc()
		batch.Set(ref, notif)
	}
	_, err := batch.Commit(ctx)
	return err
}

func (r *PedidosRepository) ObtenerNombreUsuario(ctx context.Context, uid string) string {
	doc, err := r.client.Collection("users").Doc(uid).Get(ctx)
	if err != nil {
		return "User"
	}
	data := doc.Data()
	if name, ok := data["displayName"].(string); ok && name != "" {
		return name
	}
	if email, ok := data["email"].(string); ok {
		return email
	}
	return "User"
}

// ActualizarAbono actualiza el monto abonado de un participante (campo "abono").
func (r *PedidosRepository) ActualizarAbono(ctx context.Context, pedidoID, uid string, abono float64) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Update(ctx, []firestore.Update{
			{Path: "abono", Value: abono},
		})
	return err
}

func (r *PedidosRepository) ActualizarListo(ctx context.Context, pedidoID, uid string, listo bool) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Update(ctx, []firestore.Update{
			{Path: "listo", Value: listo},
		})
	return err
}
