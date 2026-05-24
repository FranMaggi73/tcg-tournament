package pedidos

import (
	"context"
	"fmt"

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

// CrearPedido creates a new pedido document.
func (r *PedidosRepository) CrearPedido(ctx context.Context, p *models.Pedido) error {
	_, err := r.client.Collection("pedidos").Doc(p.ID).Set(ctx, p)
	return err
}

// ObtenerPedidoPorID fetches a pedido by its ID.
func (r *PedidosRepository) ObtenerPedidoPorID(ctx context.Context, id string) (*models.Pedido, error) {
	doc, err := r.client.Collection("pedidos").Doc(id).Get(ctx)
	if err != nil {
		return nil, err
	}
	var p models.Pedido
	doc.DataTo(&p)
	return &p, nil
}

// ObtenerPedidoPorInviteCode fetches a pedido by its invite code.
func (r *PedidosRepository) ObtenerPedidoPorInviteCode(ctx context.Context, code string) (*models.Pedido, error) {
	iter := r.client.Collection("pedidos").Where("inviteCode", "==", code).Documents(ctx)
	doc, err := iter.Next()
	if err == iterator.Done {
		return nil, fmt.Errorf("no pedido found with this invite code")
	}
	if err != nil {
		return nil, err
	}
	var p models.Pedido
	doc.DataTo(&p)
	return &p, nil
}

// ActualizarPedido updates an existing pedido.
func (r *PedidosRepository) ActualizarPedido(ctx context.Context, p *models.Pedido) error {
	_, err := r.client.Collection("pedidos").Doc(p.ID).Set(ctx, p)
	return err
}

// ListarPedidosComoOrganizador lists pedidos where the user is the organizer.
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

// ListarPedidosComoParticipante lists pedidos where the user is a participant.
func (r *PedidosRepository) ListarPedidosComoParticipante(ctx context.Context, uid string) ([]*models.Pedido, error) {
	// Use collection group query on participantes subcollection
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

		// Extract pedidoId from the document path: pedidos/{pedidoId}/participantes/{uid}
		path := doc.Ref.Path
		// Path format: databases/(default)/documents/pedidos/{pedidoId}/participantes/{uid}
		// We need to extract the pedidoId
		var pedidoID string
		_, err = fmt.Sscanf(path, "databases/(default)/documents/pedidos/%s/participantes/", &pedidoID)
		if err != nil {
			// Alternative parsing: split by "/"
			parts := splitPath(path)
			if len(parts) >= 4 && parts[0] == "databases" && parts[2] == "documents" && parts[3] == "pedidos" {
				pedidoID = parts[4]
			}
		}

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

// splitPath splits a Firestore document path by "/"
func splitPath(path string) []string {
	var parts []string
	start := 0
	for i := 0; i < len(path); i++ {
		if path[i] == '/' {
			parts = append(parts, path[start:i])
			start = i + 1
		}
	}
	parts = append(parts, path[start:])
	return parts
}

// UnirseAPedido adds a participant to a pedido.
func (r *PedidosRepository) UnirseAPedido(ctx context.Context, pedidoID string, p *models.Participante) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(p.UID).Set(ctx, p)
	return err
}

// ParticipanteExiste checks if a participant already exists in a pedido.
func (r *PedidosRepository) ParticipanteExiste(ctx context.Context, pedidoID, uid string) (bool, error) {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).Get(ctx)
	if err != nil {
		return false, err
	}
	return true, nil
}

// ObtenerParticipantes fetches all participants of a pedido.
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

// AgregarCarta adds a card to a participant's carta list.
func (r *PedidosRepository) AgregarCarta(ctx context.Context, pedidoID, uid string, carta *models.Carta) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Doc(carta.ID).Set(ctx, carta)
	return err
}

// ObtenerCarta fetches a specific carta.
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

// ActualizarCarta updates an existing carta.
func (r *PedidosRepository) ActualizarCarta(ctx context.Context, pedidoID, uid string, carta *models.Carta) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Doc(carta.ID).Set(ctx, carta)
	return err
}

// EliminarCarta removes a carta from a participant's list.
func (r *PedidosRepository) EliminarCarta(ctx context.Context, pedidoID, uid, cartaID string) error {
	_, err := r.client.Collection("pedidos").Doc(pedidoID).
		Collection("participantes").Doc(uid).
		Collection("cartas").Doc(cartaID).Delete(ctx)
	return err
}

// ObtenerCartasDeParticipante fetches all cartas for a participant.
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

// EscribirNotificacion writes a notification to Firestore.
func (r *PedidosRepository) EscribirNotificacion(ctx context.Context, uid string, notif *models.NotificacionPedido) error {
	_, _, err := r.client.Collection("notificaciones_pedido").Doc(uid).
		Collection("items").Add(ctx, notif)
	return err
}

// ObtenerNombreUsuario fetches the display name or email of a user from Firestore.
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