package handlers

import (
	"fmt"
	"net/http"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"

	"github.com/FranMaggi73/tcg-tournament/backend/internal/models"
	"github.com/FranMaggi73/tcg-tournament/backend/internal/pedidos"
	"github.com/FranMaggi73/tcg-tournament/backend/internal/tournament"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type PedidoHandler struct {
	repo          *pedidos.Repository
	fs            *firestore.Client
	tournamentRepo *tournament.Repository
}

func NewPedidoHandler(repo *pedidos.Repository, fs *firestore.Client, tournamentRepo *tournament.Repository) *PedidoHandler {
	return &PedidoHandler{
		repo:            repo,
		fs:              fs,
		tournamentRepo: tournamentRepo,
	}
}

// CreatePedido crea un nuevo pedido (protegida)
func (h *PedidoHandler) CreatePedido(c *gin.Context) {
	var req struct {
		Nombre     string  `json:"nombre"`
		Vendedor   string  `json:"vendedor"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr, ok := uid.(string)
	if !ok {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error interno de autenticación"})
		return
	}

	pedido := &models.Pedido{
		Nombre:       req.Nombre,
		Vendedor:     req.Vendedor,
		OrganizadorID: uidStr,
		Estado:       "abierto",
		CostoEnvio:   0,
		Traking:      "",
		Courier:      "",
	}

	if err := h.repo.CreatePedido(c.Request.Context(), pedido); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, pedido)
}

// GetPedido obtiene un pedido completo con participantes (pública y protegida)
func (h *PedidoHandler) GetPedido(c *gin.Context) {
	pedidoID := c.Param("id")

	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	c.JSON(http.StatusOK, pedido)
}

// GetPedidoByInviteCode obtiene un pedido por código de invitación (pública)
func (h *PedidoHandler) GetPedidoByInviteCode(c *gin.Context) {
	inviteCode := c.Param("inviteCode")

	pedido, err := h.repo.GetPedidoByInviteCode(c.Request.Context(), inviteCode)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Código de invitación inválido o pedido no encontrado"})
		return
	}

	c.JSON(http.StatusOK, pedido)
}

// JoinPedido permite unirse a un pedido (pública con auth)
func (h *PedidoHandler) JoinPedido(c *gin.Context) {
	pedidoID := c.Param("id")

	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	// Verificar que el pedido esté en estado "abierto"
	if pedido.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "El pedido está cerrado o en otro estado, no se puede unir"})
		return
	}

	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	// Obtener email y nombre del usuario desde Firestore users (obtener perfil real)
	userDoc, err := h.fs.Collection("users").Doc(uidStr).Get(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error al obtener datos del usuario"})
		return
	}
	var userData struct {
		DisplayName string `json:"displayName"`
		Email       string `json:"email"`
	}
	if err := userDoc.DataTo(&userData); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error al parsear datos del usuario"})
		return
	}

	participante := &models.Participante{
		UID:      uidStr,
		Nombre:   userData.DisplayName,
		Email:    userData.Email,
		FCMToken: nil,
	}

	if err := h.repo.AddParticipante(c.Request.Context(), pedidoID, participante); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Te has unido al pedido exitámente"})
}

// GetPedidosUsuario obtiene los pedidos de un usuario (protegida)
func (h *PedidoHandler) GetPedidosUsuario(c *gin.Context) {
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	// Buscar pedidos donde el usuario sea organizador
	organizadorIter := h.fs.Collection(pedidos.PEDIDOS_COLLECTION).
		Where("organizadorId", "==", uidStr).
		Documents(c.Request.Context())

	defer organizadorIter.Stop()

	var pedidosOrganizador []*models.Pedido
	for {
		dsnap, err := organizadorIter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		var p models.Pedido
		dsnap.DataTo(&p)
		pedidosOrganizador = append(pedidosOrganizador, &p)
	}

	// Buscar pedidos donde el usuario sea participante
	allPedidosIter := h.fs.Collection(pedidos.PEDIDOS_COLLECTION).Documents(c.Request.Context())
	defer allPedidosIter.Stop()

	var pedidos []*models.Pedido
	for {
		dsnap, err := allPedidosIter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		var p models.Pedido
		dsnap.DataTo(&p)
		// Verificar si el usuario es participante
		_, err = h.repo.GetParticipante(c.Request.Context(), p.ID, uidStr)
		if err == nil {
			// Si existe, el usuario es participante
			pedidos = append(pedidos, &p)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"como_organizador": pedidosOrganizador,
		"como_participante": pedidos,
	})
}

// AddCarta agrega una carta a un participante en un pedido (protegida)
func (h *PedidoHandler) AddCarta(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	var req struct {
		Nombre         string  `json:"nombre"`
		Imagen         string  `json:"imagen"`
		CardID         int     `json:"cardId"`
		Cantidad       int     `json:"cantidad"`
		PrecioUnitario float64 `json:"precioUnitario"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Verificar que el pedido existe y el usuario es participante
	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	_, err = h.repo.GetParticipante(c.Request.Context(), pedidoID, uidStr)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "No eres participante de este pedido"})
		return
	}

	// Verificar que el pedido está en estado "abierto"
	if pedido.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "El pedido está cerrado, no se puede agregar cartas"})
		return
	}

	subtotal := float64(req.Cantidad) * req.PrecioUnitario

	carta := &models.Carta{
		Nombre:         req.Nombre,
		Imagen:         req.Imagen,
		CardID:         req.CardID,
		Cantidad:       req.Cantidad,
		PrecioUnitario: req.PrecioUnitario,
		Subtotal:       subtotal,
	}

	if err := h.repo.AddCarta(c.Request.Context(), pedidoID, uidStr, carta); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, carta)
}

// UpdateCarta actualiza una carta de un participante (protegida)
func (h *PedidoHandler) UpdateCarta(c *gin.Context) {
	pedidoID := c.Param("id")
	cartaID := c.Param("cartaId")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	var req struct {
		Cantidad       int     `json:"cantidad"`
		PrecioUnitario float64 `json:"precioUnitario"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Verificar que el pedido existe y el usuario es participante
	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	// Verificar que el pedido está en estado "abierto"
	if pedido.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "El pedido está cerrado, no se puede editar cartas"})
		return
	}

	// Obtener la carta existente para verificar que pertenece al usuario
	carta, err := h.repo.GetCarta(c.Request.Context(), pedidoID, uidStr, cartaID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Carta no encontrada"})
		return
	}

	// Actualizar solo los campos que se pueden modificar
	subtotal := float64(req.Cantidad) * req.PrecioUnitario

	cartaActualizado := &models.Carta{
		ID:             cartaID,
		Nombre:         carta.Nombre,
		Imagen:         carta.Imagen,
		CardID:         carta.CardID,
		Cantidad:       req.Cantidad,
		PrecioUnitario: req.PrecioUnitario,
		Subtotal:       subtotal,
	}

	if err := h.repo.UpdateCarta(c.Request.Context(), pedidoID, uidStr, cartaID, cartaActualizado); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, cartaActualizado)
}

// DeleteCarta elimina una carta de un participante (protegida)
func (h *PedidoHandler) DeleteCarta(c *gin.Context) {
	pedidoID := c.Param("id")
	cartaID := c.Param("cartaId")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	// Verificar que el pedido existe y el usuario es participante
	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	// Verificar que el pedido está en estado "abierto"
	if pedido.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "El pedido está cerrado, no se puede eliminar cartas"})
		return
	}

	// Obtener la carta para verificar que pertenece al usuario
	_, err = h.repo.GetCarta(c.Request.Context(), pedidoID, uidStr, cartaID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Carta no encontrada"})
		return
	}

	if err := h.repo.DeleteCarta(c.Request.Context(), pedidoID, uidStr, cartaID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Carta eliminada"})
}

// CerrarPedido cierra un pedido y calcula totales (solo organizador)
func (h *PedidoHandler) CerrarPedido(c *gin.Context) {
	pedidoID := c.Param("id")

	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	// Verificar que el usuario es el organizador
	if pedido.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Solo el organizador puede cerrar el pedido"})
		return
	}

	// Verificar que el pedido está en estado "abierto"
	if pedido.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "El pedido ya está cerrado o en otro estado"})
		return
	}

	var req struct {
		CostoEnvio float64 `json:"costoEnvio"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Calcular totales por participante
	totales, err := h.repo.CalculateTotals(c.Request.Context(), pedidoID, req.CostoEnvio)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Actualizar estado del pedido
	pedido.Estado = "cerrado"
	pedido.CostoEnvio = req.CostoEnvio
	if err := h.repo.UpdatePedido(c.Request.Context(), pedido); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Crear notificaciones de cobro para cada participante
	for uid, total := range totales {
		// Obtener datos del participante
		_, err := h.repo.GetParticipante(c.Request.Context(), pedidoID, uid)
		if err != nil {
			continue // Saltar si no se encuentra
		}

		// Crear notificación en notificaciones_pedido/{uid}/items
		notificationID := uuid.NewString()
		notification := map[string]interface{}{
			"pedidoId":       pedidoID,
			"pedidoNombre":   pedido.Nombre,
			"tipo":           "cobro",
			"subtotalCartas": total - req.CostoEnvio/float64(len(totales)),
			"costoEnvioPropio": req.CostoEnvio / float64(len(totales)),
			"total":          total,
			"leida":          false,
			"creadaEn":       time.Now(),
		}

		_, err = h.fs.Collection("notificaciones_pedido").
			Doc(uid).
			Collection("items").
			Doc(notificationID).
			Set(c.Request.Context(), notification)
		if err != nil {
			// Log error but continue with other notifications
			fmt.Printf("Error creating notification for %s: %v\n", uid, err)
		}
	}

	c.JSON(http.StatusOK, gin.H{"message": "Pedido cerrado y notificaciones de cobro enviadas"})
}

// AddTracking agrega traking y courier al pedido (solo organizador)
func (h *PedidoHandler) AddTracking(c *gin.Context) {
	pedidoID := c.Param("id")

	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	// Verificar que el usuario es el organizador
	if pedido.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Solo el organizador puede actualizar el tracking"})
		return
	}

	var req struct {
		Traking  string `json:"traking"`
		Courier  string `json:"courier"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Actualizar pedido
	pedido.Traking = req.Traking
	pedido.Courier = req.Courier
	pedido.Estado = "en_camino"

	if err := h.repo.UpdatePedido(c.Request.Context(), pedido); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Tracking actualizado y estado cambiado a 'en_camino'"})
}

// MarkAsDelivered marca un pedido como entregado (solo organizador)
func (h *PedidoHandler) MarkAsDelivered(c *gin.Context) {
	pedidoID := c.Param("id")

	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	// Verificar que el usuario es el organizador
	if pedido.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Solo el organizador puede marcar como entregado"})
		return
	}

	// Actualizar pedido
	pedido.Estado = "entregado"

	if err := h.repo.UpdatePedido(c.Request.Context(), pedido); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Crear notificaciones de llegada para todos los participantes
	participantes, err := h.repo.GetParticipantes(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for _, p := range participantes {
		notificationID := uuid.NewString()
		notification := map[string]interface{}{
			"pedidoId":     pedidoID,
			"pedidoNombre": pedido.Nombre,
			"tipo":         "llegada",
			"leida":        false,
			"creadaEn":     time.Now(),
		}

		_, err = h.fs.Collection("notificaciones_pedido").
			Doc(p.UID).
			Collection("items").
			Doc(notificationID).
			Set(c.Request.Context(), notification)
		if err != nil {
			fmt.Printf("Error creating arrival notification for %s: %v\n", p.UID, err)
		}
	}

	c.JSON(http.StatusOK, gin.H{"message": "Pedido marcado como entregado y notificaciones enviadas"})
}

// GetParticipantesConCartas obtiene los participantes con sus cartas para un pedido (protegida)
func (h *PedidoHandler) GetParticipantesConCartas(c *gin.Context) {
	pedidoID := c.Param("id")

	// Verificar que el pedido existe
	pedido, err := h.repo.GetPedido(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}

	// Verificar que el usuario tiene acceso (es organizador o participante)
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	if pedido.OrganizadorID != uidStr {
		// Verificar si es participante
		_, err := h.repo.GetParticipante(c.Request.Context(), pedidoID, uidStr)
		if err != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": "No tienes permisos para ver este pedido"})
			return
		}
	}

	participantes, err := h.repo.GetParticipantesConCartas(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, participantes)
}

// InvitarAmigo envía una invitación a un amigo para unirse a un pedido (solo organizador)
func (h *PedidoHandler) InvitarAmigo(c *gin.Context) {
	var req struct {
		FriendId     string `json:"friendId"`
		SenderId     string `json:"senderId"`
		PedidoId     string `json:"pedidoId"`
		InviteCode   string `json:"inviteCode"`
		PedidoNombre string `json:"pedidoNombre"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Verificar que el usuario está autenticado
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Usuario no autenticado"})
		return
	}
	uidStr := uid.(string)

	// Verificar que el senderId coincide con el usuario autenticado
	if req.SenderId != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "No puedes enviar una invitación en nombre de otro usuario"})
		return
	}

	// Verificar que el usuario es el organizador del pedido
	pedido, err := h.repo.GetPedido(c.Request.Context(), req.PedidoId)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido no encontrado"})
		return
	}
	if pedido.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Solo el organizador puede enviar invitaciones"})
		return
	}

	// Verificar que el código de invitación es correcto
	if pedido.InviteCode != req.InviteCode {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Código de invitación inválido"})
		return
	}

	// Crear notificación en notificaciones_pedido/{friendId}/items
	notificationID := uuid.NewString()
	notification := map[string]interface{}{
		"pedidoId":       req.PedidoId,
		"pedidoNombre":   req.PedidoNombre,
		"tipo":           "invitacion_pedido",
		"inviteCode":     req.InviteCode,
		"organizadorNombre": uidStr, // Podríamos obtener el displayName real desde users
		"leida":          false,
		"creadaEn":       time.Now(),
	}

	_, err = h.fs.Collection("notificaciones_pedido").
		Doc(req.FriendId).
		Collection("items").
		Doc(notificationID).
		Set(c.Request.Context(), notification)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error al enviar invitación"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Invitación enviada exitosamente"})
}