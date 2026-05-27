package models

import "time"

// Pedido represents a group order for Yu-Gi-Oh cards.
type Pedido struct {
	ID            string    `json:"id" firestore:"id"`
	Nombre        string    `json:"nombre" firestore:"nombre"`
	Vendedor      string    `json:"vendedor" firestore:"vendedor"`
	OrganizadorID string    `json:"organizadorId" firestore:"organizadorId"`
	Estado        string    `json:"estado" firestore:"estado"` // "abierto", "cerrado", "en_camino", "entregado"
	CostoEnvio    float64   `json:"costoEnvio" firestore:"costoEnvio"`
	Tracking      string    `json:"tracking" firestore:"tracking"`
	Courier       string    `json:"courier" firestore:"courier"`
	InviteCode    string    `json:"inviteCode" firestore:"inviteCode"`
	CreadoEn      time.Time `json:"creadoEn" firestore:"creadoEn"`
}

// Participante represents a participant in a group order.
type Participante struct {
	UID      string  `json:"uid" firestore:"uid"`
	Nombre   string  `json:"nombre" firestore:"nombre"`
	Email    string  `json:"email" firestore:"email"`
	FCMToken *string `json:"fcmToken" firestore:"fcmToken"`
	// Abono es cuánto ya pagó este participante (registrado por el organizador).
	Abono float64 `json:"abono" firestore:"abono"`
}

// Carta represents a Yu-Gi-Oh card in a participant's order.
type Carta struct {
	ID             string  `json:"id" firestore:"id"`
	Nombre         string  `json:"nombre" firestore:"nombre"`
	Imagen         string  `json:"imagen" firestore:"imagen"`
	CardID         int     `json:"cardId" firestore:"cardId"`
	Cantidad       int     `json:"cantidad" firestore:"cantidad"`
	PrecioUnitario float64 `json:"precioUnitario" firestore:"precioUnitario"`
	Subtotal       float64 `json:"subtotal" firestore:"subtotal"`
	Rareza         string  `json:"rareza" firestore:"rareza"` // Yu-Gi-Oh rarity, "Sin especificar" by default
}

// NotificacionPedido represents a notification for group order events.
type NotificacionPedido struct {
	PedidoID          string  `json:"pedidoId" firestore:"pedidoId"`
	PedidoNombre      string  `json:"pedidoNombre" firestore:"pedidoNombre"`
	Tipo              string  `json:"tipo" firestore:"tipo"` // "invitacion_pedido", "cobro", "llegada"
	InviteCode        string  `json:"inviteCode" firestore:"inviteCode"`
	OrganizadorNombre string  `json:"organizadorNombre" firestore:"organizadorNombre"`
	SubtotalCartas    float64 `json:"subtotalCartas" firestore:"subtotalCartas"`
	CostoEnvioPropio  float64 `json:"costoEnvioPropio" firestore:"costoEnvioPropio"`
	Total             float64 `json:"total" firestore:"total"`
	// Abono y Restante se calculan al cerrar para reflejar lo que ya pagó.
	Abono    float64   `json:"abono" firestore:"abono"`
	Restante float64   `json:"restante" firestore:"restante"`
	Leida    bool      `json:"leida" firestore:"leida"`
	CreadaEn time.Time `json:"creadaEn" firestore:"creadaEn"`
}
