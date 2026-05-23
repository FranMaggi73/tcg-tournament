package models

import (
	"time"
)

// Pedido representa un pedido grupal de cartas Yu-Gi-Oh
type Pedido struct {
	ID           string    `json:"id" firestore:"id"`
	Nombre       string    `json:"nombre" firestore:"nombre"`
	Vendedor     string    `json:"vendedor" firestore:"vendedor"`
	OrganizadorID string   `json:"organizadorId" firestore:"organizadorId"`
	Estado       string    `json:"estado" firestore:"estado"` // "abierto", "cerrado", "en_camino", "entregado"
	CostoEnvio   float64   `json:"costoEnvio" firestore:"costoEnvio"` // nullable en Firestore, pero usamos 0 si no aplica
	Traking      string    `json:"traking" firestore:"traking"`
	Courier      string    `json:"courier" firestore:"courier"`
	InviteCode   string    `json:"inviteCode" firestore:"inviteCode"`
	CreadoEn     time.Time `json:"creadoEn" firestore:"creadoEn"`
}

// Participante representa un participante en un pedido
type Participante struct {
	ID        string    `json:"id" firestore:"id"`
	UID       string    `json:"uid" firestore:"uid"`
	Nombre    string    `json:"nombre" firestore:"nombre"`
	Email     string    `json:"email" firestore:"email"`
	FCMToken  *string   `json:"fcmToken" firestore:"fcmToken,omitempty"`
	Cartas    []*Carta  `json:"cartas" firestore:"-"` // No se guarda en Firestore, se llena al consultar
}

// Carta representa una carta en la lista de un participante
type Carta struct {
	ID             string  `json:"id" firestore:"id"`
	Nombre         string  `json:"nombre" firestore:"nombre"`
	Imagen         string  `json:"imagen" firestore:"imagen"`
	CardID         int     `json:"cardId" firestore:"cardId"`
	Cantidad       int     `json:"cantidad" firestore:"cantidad"`
	PrecioUnitario float64 `json:"precioUnitario" firestore:"precioUnitario"`
	Subtotal       float64 `json:"subtotal" firestore:"subtotal"` // cantidad * precioUnitario
}