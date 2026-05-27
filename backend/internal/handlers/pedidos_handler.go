package handlers

import (
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/FranMaggi73/tcg-tournament/backend/internal/models"
	"github.com/FranMaggi73/tcg-tournament/backend/internal/pedidos"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type PedidosHandler struct {
	repo *pedidos.PedidosRepository
}

func NewPedidosHandler(repo *pedidos.PedidosRepository) *PedidosHandler {
	return &PedidosHandler{
		repo: repo,
	}
}

// CrearPedido creates a new group order. (Protected)
func (h *PedidosHandler) CrearPedido(c *gin.Context) {
	var req struct {
		Nombre   string `json:"nombre"`
		Vendedor string `json:"vendedor"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	p := &models.Pedido{
		ID:            uuid.NewString(),
		Nombre:        req.Nombre,
		Vendedor:      req.Vendedor,
		OrganizadorID: uidStr,
		Estado:        "abierto",
		InviteCode:    uuid.NewString()[:8],
		CreadoEn:      time.Now(),
	}

	if err := h.repo.CrearPedido(c.Request.Context(), p); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	displayName := h.repo.ObtenerNombreUsuario(c.Request.Context(), uidStr)
	organizador := &models.Participante{
		UID:    uidStr,
		Nombre: displayName,
	}
	_ = h.repo.UnirseAPedido(c.Request.Context(), p.ID, organizador)

	c.JSON(http.StatusCreated, p)
}

// ObtenerPedidoPorInviteCode returns basic pedido info by invite code. (Public)
func (h *PedidosHandler) ObtenerPedidoPorInviteCode(c *gin.Context) {
	inviteCode := c.Param("inviteCode")
	p, err := h.repo.ObtenerPedidoPorInviteCode(c.Request.Context(), inviteCode)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"id":         p.ID,
		"nombre":     p.Nombre,
		"vendedor":   p.Vendedor,
		"estado":     p.Estado,
		"inviteCode": p.InviteCode,
	})
}

// ListarPedidos lists all pedidos for the authenticated user. (Protected)
func (h *PedidosHandler) ListarPedidos(c *gin.Context) {
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	organizadorPedidos, err := h.repo.ListarPedidosComoOrganizador(c.Request.Context(), uidStr)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	participantePedidos, err := h.repo.ListarPedidosComoParticipante(c.Request.Context(), uidStr)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	seen := make(map[string]*models.Pedido)
	for _, p := range organizadorPedidos {
		seen[p.ID] = p
	}
	for _, p := range participantePedidos {
		seen[p.ID] = p
	}

	var result []*models.Pedido
	for _, p := range seen {
		result = append(result, p)
	}

	if result == nil {
		result = []*models.Pedido{}
	}

	c.JSON(http.StatusOK, result)
}

// ObtenerPedido returns a complete pedido with participants and their cartas. (Protected)
func (h *PedidosHandler) ObtenerPedido(c *gin.Context) {
	id := c.Param("id")
	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), id)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	participantes, err := h.repo.ObtenerParticipantes(c.Request.Context(), p.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if participantes == nil {
		participantes = []*models.Participante{}
	}

	c.JSON(http.StatusOK, gin.H{
		"pedido":        p,
		"participantes": participantes,
	})
}

// UnirseAPedido joins a user to a pedido. (Protected)
func (h *PedidosHandler) UnirseAPedido(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	if p.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Only open pedidos can be joined"})
		return
	}

	existe, err := h.repo.ParticipanteExiste(c.Request.Context(), pedidoID, uidStr)
	if err == nil && existe {
		c.JSON(http.StatusBadRequest, gin.H{"error": "You are already a participant"})
		return
	}

	displayName := h.repo.ObtenerNombreUsuario(c.Request.Context(), uidStr)

	participante := &models.Participante{
		UID:    uidStr,
		Nombre: displayName,
	}

	if err := h.repo.UnirseAPedido(c.Request.Context(), pedidoID, participante); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Successfully joined pedido", "pedidoId": p.ID})
}

// AgregarCarta adds a carta to the authenticated user's list. (Protected)
func (h *PedidosHandler) AgregarCarta(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	var req struct {
		ID             string  `json:"id"`
		Nombre         string  `json:"nombre"`
		Imagen         string  `json:"imagen"`
		CardID         int     `json:"cardId"`
		Cantidad       int     `json:"cantidad"`
		PrecioUnitario float64 `json:"precioUnitario"`
		Rareza         string  `json:"rareza"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if req.ID == "" {
		req.ID = uuid.NewString()
	}
	if req.Rareza == "" {
		req.Rareza = "Sin especificar"
	}

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	if p.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Cannot add cards to a closed pedido"})
		return
	}

	existe, err := h.repo.ParticipanteExiste(c.Request.Context(), pedidoID, uidStr)
	if err != nil || !existe {
		c.JSON(http.StatusForbidden, gin.H{"error": "You are not a participant in this pedido"})
		return
	}

	carta := &models.Carta{
		ID:             req.ID,
		Nombre:         req.Nombre,
		Imagen:         req.Imagen,
		CardID:         req.CardID,
		Cantidad:       req.Cantidad,
		PrecioUnitario: req.PrecioUnitario,
		Subtotal:       float64(req.Cantidad) * req.PrecioUnitario,
		Rareza:         req.Rareza,
	}

	if err := h.repo.AgregarCarta(c.Request.Context(), pedidoID, uidStr, carta); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, carta)
}

// EditarCarta updates a carta owned by the authenticated user. (Protected)
func (h *PedidosHandler) EditarCarta(c *gin.Context) {
	pedidoID := c.Param("id")
	cartaID := c.Param("cartaId")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	carta, err := h.repo.ObtenerCarta(c.Request.Context(), pedidoID, uidStr, cartaID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Carta not found or not authorized"})
		return
	}

	var req struct {
		Nombre         string  `json:"nombre"`
		Imagen         string  `json:"imagen"`
		CardID         int     `json:"cardId"`
		Cantidad       int     `json:"cantidad"`
		PrecioUnitario float64 `json:"precioUnitario"`
		Rareza         string  `json:"rareza"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if req.Rareza == "" {
		req.Rareza = carta.Rareza
	}

	carta.Nombre = req.Nombre
	carta.Imagen = req.Imagen
	carta.CardID = req.CardID
	carta.Cantidad = req.Cantidad
	carta.PrecioUnitario = req.PrecioUnitario
	carta.Subtotal = float64(req.Cantidad) * req.PrecioUnitario
	carta.Rareza = req.Rareza

	if err := h.repo.ActualizarCarta(c.Request.Context(), pedidoID, uidStr, carta); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, carta)
}

// EliminarCarta removes a carta owned by the authenticated user. (Protected)
func (h *PedidosHandler) EliminarCarta(c *gin.Context) {
	pedidoID := c.Param("id")
	cartaID := c.Param("cartaId")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	_, err := h.repo.ObtenerCarta(c.Request.Context(), pedidoID, uidStr, cartaID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Carta not found or not authorized"})
		return
	}

	if err := h.repo.EliminarCarta(c.Request.Context(), pedidoID, uidStr, cartaID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Carta removed"})
}

// CerrarPedido closes a pedido and creates charge notifications. (Protected - Organizer Only)
func (h *PedidosHandler) CerrarPedido(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	var req struct {
		CostoEnvio float64 `json:"costoEnvio"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	if p.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Only the organizer can close the pedido"})
		return
	}

	if p.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Pedido is not open"})
		return
	}

	participantes, err := h.repo.ObtenerParticipantes(c.Request.Context(), p.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if len(participantes) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No hay participantes en este pedido"})
		return
	}

	// Leer cartas de todos los participantes en paralelo.
	type resultadoCarta struct {
		uid            string
		subtotalCartas float64
		cantidadCartas int
		err            error
	}

	resultados := make([]resultadoCarta, 0, len(participantes))
	var mu sync.Mutex
	var wg sync.WaitGroup

	for _, part := range participantes {
		wg.Add(1)
		go func(part *models.Participante) {
			defer wg.Done()
			cartas, err := h.repo.ObtenerCartasDeParticipante(c.Request.Context(), p.ID, part.UID)
			if err != nil {
				mu.Lock()
				resultados = append(resultados, resultadoCarta{uid: part.UID, err: err})
				mu.Unlock()
				return
			}
			var subtotal float64
			for _, carta := range cartas {
				subtotal += carta.Subtotal
			}
			mu.Lock()
			resultados = append(resultados, resultadoCarta{
				uid:            part.UID,
				subtotalCartas: subtotal,
				cantidadCartas: len(cartas),
			})
			mu.Unlock()
		}(part)
	}
	wg.Wait()

	// Separar participantes con cartas de los que no tienen.
	var conCartas []resultadoCarta
	for _, res := range resultados {
		if res.err != nil {
			continue
		}
		if res.cantidadCartas == 0 {
			if res.uid != p.OrganizadorID {
				if err := h.repo.RemoverParticipante(c.Request.Context(), p.ID, res.uid); err != nil {
					log.Printf("CerrarPedido: error removiendo participante sin cartas %s: %v", res.uid, err)
				}
			}

		} else {
			conCartas = append(conCartas, res)
		}
	}

	if len(conCartas) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ningún participante tiene cartas cargadas"})
		return
	}

	// El costo de envío se divide solo entre quienes tienen cartas.
	costoEnvioPropio := req.CostoEnvio / float64(len(conCartas))

	// Construir mapa de abonos a partir de la lista de participantes ya cargada.
	abonoMap := make(map[string]float64, len(participantes))
	for _, part := range participantes {
		abonoMap[part.UID] = part.Abono
	}

	// Construir notificaciones solo para participantes con saldo pendiente.
	// Si restante <= 0 (ya pagaron todo), no se les notifica.
	notifs := make(map[string]*models.NotificacionPedido, len(conCartas))
	for _, res := range conCartas {
		if res.uid == p.OrganizadorID {
			continue
		}
		total := res.subtotalCartas + costoEnvioPropio
		abono := abonoMap[res.uid]
		restante := total - abono

		if restante <= 0 {
			continue
		}

		notifs[res.uid] = &models.NotificacionPedido{
			PedidoID:         p.ID,
			PedidoNombre:     p.Nombre,
			Tipo:             "cobro",
			SubtotalCartas:   res.subtotalCartas,
			CostoEnvioPropio: costoEnvioPropio,
			Total:            total,
			Abono:            abono,
			Restante:         restante,
			Leida:            false,
			CreadaEn:         time.Now(),
		}
	}

	if len(notifs) > 0 {
		if err := h.repo.EscribirNotificaciones(c.Request.Context(), notifs); err != nil {
			log.Printf("CerrarPedido: error escribiendo notificaciones en batch: %v", err)
		}
	}

	p.Estado = "cerrado"
	p.CostoEnvio = req.CostoEnvio
	if err := h.repo.ActualizarPedido(c.Request.Context(), p); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Pedido closed and notifications sent"})
}

// ReabrirPedido vuelve un pedido cerrado a estado "abierto". Solo desde "cerrado". (Protected - Organizer Only)
func (h *PedidosHandler) ReabrirPedido(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}
	if p.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Solo el organizador puede reabrir el pedido"})
		return
	}
	if p.Estado != "cerrado" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Solo se pueden reabrir pedidos en estado 'cerrado'"})
		return
	}

	p.Estado = "abierto"
	p.CostoEnvio = 0
	if err := h.repo.ActualizarPedido(c.Request.Context(), p); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Pedido reabierto correctamente"})
}

// ActualizarAbono registra cuánto ya abonó un participante. Solo el organizador. (Protected)
func (h *PedidosHandler) ActualizarAbono(c *gin.Context) {
	pedidoID := c.Param("id")
	participanteUID := c.Param("uid")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}
	if p.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Solo el organizador puede registrar abonos"})
		return
	}

	var req struct {
		Abono float64 `json:"abono"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Abono < 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "El abono no puede ser negativo"})
		return
	}

	if err := h.repo.ActualizarAbono(c.Request.Context(), pedidoID, participanteUID, req.Abono); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Abono actualizado"})
}

func (h *PedidosHandler) ActualizarListo(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	var req struct {
		Listo bool `json:"listo"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Verificar que es participante
	existe, err := h.repo.ParticipanteExiste(c.Request.Context(), pedidoID, uidStr)
	if err != nil || !existe {
		c.JSON(http.StatusForbidden, gin.H{"error": "No sos participante de este pedido"})
		return
	}

	if err := h.repo.ActualizarListo(c.Request.Context(), pedidoID, uidStr, req.Listo); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Estado actualizado"})
}

// ActualizarTracking updates tracking info and sets estado to "en_camino". (Protected - Organizer Only)
func (h *PedidosHandler) ActualizarTracking(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	var req struct {
		Tracking string `json:"tracking"`
		Courier  string `json:"courier"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	if p.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Only the organizer can update tracking"})
		return
	}

	p.Tracking = req.Tracking
	p.Courier = req.Courier
	p.Estado = "en_camino"

	if err := h.repo.ActualizarPedido(c.Request.Context(), p); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Tracking updated"})
}

func (h *PedidosHandler) MarcarEntregado(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	if p.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Only the organizer can mark as delivered"})
		return
	}

	participantes, err := h.repo.ObtenerParticipantes(c.Request.Context(), p.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	notifs := make(map[string]*models.NotificacionPedido, len(participantes))
	for _, part := range participantes {
		if part.UID == p.OrganizadorID {
			continue
		}
		notifs[part.UID] = &models.NotificacionPedido{
			PedidoID:     p.ID,
			PedidoNombre: p.Nombre,
			Tipo:         "llegada",
			Leida:        false,
			CreadaEn:     time.Now(),
		}
	}

	if len(notifs) > 0 {
		if err := h.repo.EscribirNotificaciones(c.Request.Context(), notifs); err != nil {
			log.Printf("MarcarEntregado: error escribiendo notificaciones en batch: %v", err)
		}
	}

	p.Estado = "entregado"
	if err := h.repo.ActualizarPedido(c.Request.Context(), p); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Pedido marked as delivered"})
}

// EliminarPedido borra un pedido abierto. (Protected - Organizer Only)
func (h *PedidosHandler) EliminarPedido(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	if p.OrganizadorID != uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "Solo el organizador puede eliminar el pedido"})
		return
	}

	if p.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Solo se pueden eliminar pedidos en estado abierto"})
		return
	}

	if err := h.repo.EliminarPedido(c.Request.Context(), pedidoID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Pedido eliminado correctamente"})
}

// SalirDePedido permite a un participante (no organizador) salirse del pedido. (Protected)
func (h *PedidosHandler) SalirDePedido(c *gin.Context) {
	pedidoID := c.Param("id")
	uid, exists := c.Get("uid")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "User not authenticated"})
		return
	}
	uidStr := uid.(string)

	p, err := h.repo.ObtenerPedidoPorID(c.Request.Context(), pedidoID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Pedido not found"})
		return
	}

	if p.OrganizadorID == uidStr {
		c.JSON(http.StatusForbidden, gin.H{"error": "El organizador no puede salirse del pedido"})
		return
	}

	if p.Estado != "abierto" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Solo se puede salir de pedidos abiertos"})
		return
	}

	existe, err := h.repo.ParticipanteExiste(c.Request.Context(), pedidoID, uidStr)
	if err != nil || !existe {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No sos participante de este pedido"})
		return
	}

	if err := h.repo.RemoverParticipante(c.Request.Context(), pedidoID, uidStr); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Saliste del pedido correctamente"})
}
