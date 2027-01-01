import type { Timestamp } from 'firebase/firestore';

export interface FirebaseUser {
	uid: string;
	email: string | null;
	displayName: string | null;
	photoURL: string | null;
}

export interface Tournament {
	id: string;
	name: string;
	createdBy: string; // UID of the judge
	date: Date;
	status: 'registration' | 'playing' | 'completed';
	currentRound: number;
	totalRounds: number;
	format: 'BO1' | 'BO3';
	/** Ronda en curso. Los torneos viejos no lo tienen: se busca por número. */
	currentRoundId?: string;
	/** Encendido mientras se borra. */
	deleting?: boolean;
	/** Solo en torneos viejos. Ahora el código vive en `tournament_codes`. */
	inviteCode?: string;
	/** Reloj de la ronda, solo si el juez lo arrancó. Leerlo siempre con `relojDe`. */
	clock?: Clock;
	/** La última ronda a la que se volvió atrás. Vale si es la ronda en curso: leerlo con `reabierta`. */
	reopened?: string;
	/** La liga a la que pertenece. Los torneos sueltos no lo tienen. */
	leagueId?: string;
}

/** Un jugador adentro de una liga: lo justo para la tabla. */
export interface LeaguePlayer {
	/** UID, o el id de su ficha en ese torneo si no tiene cuenta. */
	id: string;
	name: string;
	/** Puesto final; 0 mientras el torneo no terminó, o si terminó sin ningún resultado. */
	rank: number;
	/** Jugó sin cuenta: el id vale solo para ese torneo. */
	guest?: boolean;
}

export interface LeagueTournament {
	name: string;
	date: Timestamp | Date | null;
	/** Terminó y suma. */
	done: boolean;
	/** Vacío hasta que empieza. */
	players: LeaguePlayer[];
}

export interface League {
	id: string;
	name: string;
	createdBy: string;
	createdAt: Timestamp | Date;
	/** `closed` es de solo lectura. */
	status: 'open' | 'closed';
	/** Puntos del 1.º, del 2.º y así. */
	points: number[];
	/** Puntos del resto de los que jugaron. */
	rest: number;
	/** Copia de los puestos de cada torneo, por id. Los puntos no se guardan: salen de acá cada vez. */
	tournaments: Record<string, LeagueTournament>;
	/** UID de quienes jugaron en alguno de sus torneos: son los que pueden verla. */
	members: string[];
	/** Quién es cada jugador sin cuenta, si el organizador lo dijo: id de su ficha → id de la fila a la que suma. */
	links: Record<string, string>;
	/** El último torneo que se tocó: con eso las reglas lo comprueban. */
	changed?: string;
}

/** Falta `left` menos lo que pasó desde `startedAt` hasta `pausedAt`, o hasta ahora si no está en pausa. */
export interface Clock {
	/** La ronda a la que pertenece: en otra no vale. */
	roundId: string;
	/** Milisegundos que faltaban en `startedAt`. */
	left: number;
	startedAt: Timestamp;
	pausedAt: Timestamp | null;
}

export interface Player {
	id: string;
	/** UID de la cuenta; vacío si la agregó el juez. En torneos viejos puede faltar. */
	uid?: string;
	name: string;
	totalScore: number;
	wins: number;
	losses: number;
	// Desempates oficiales, en orden. Faltan en torneos sin migrar.
	/** Partidas ganadas por los rivales, de 0 a 100 con un decimal. */
	opponentWinPct?: number;
	/** Lo mismo, de los rivales de los rivales. */
	opponentOpponentWinPct?: number;
	/** Suma de los cuadrados de las rondas perdidas. */
	lostRoundsSquared?: number;
	/** Puesto en la tabla. Se repite si no hay forma de separarlos; 0 si todavía no hay resultados. */
	rank?: number;
	status: 'active' | 'dropped';
	hadBye: boolean;
}

export interface Round {
	id: string;
	tournamentId: string;
	roundNumber: number;
	status: 'pairing' | 'playing' | 'completed';
	createdAt: Date;
	/** Partidas sin resultado. Las rondas viejas no lo tienen. */
	pending?: number;
	/** Sube con cada resultado, para que dos pestañas no se pisen. */
	version?: number;
	/** La última partida que cargó un jugador: con eso las reglas comprueban la cuenta de pendientes. */
	lastMatch?: string;
}

export interface Match {
	id: string;
	roundId: string;
	player1Id: string; // UID
	player2Id: string; // UID, "BYE" for byes
	player1Score: number;
	player2Score: number;
	winnerId: string | null; // Ganador; vacío en una partida completa es doble derrota
	status: 'scheduled' | 'completed';
	// Faltan en los resultados de antes y en los que cerró el tiempo. Leerlos con `torneo/carga.ts`.
	/** Quién cargó el resultado. */
	loadedBy?: 'player1' | 'player2' | 'judge';
	/** Lo último que cargó cada jugador. */
	report1?: Report;
	report2?: Report;
}

export interface Report {
	player1Score: number;
	player2Score: number;
	winnerId: string;
	/** Cuántas veces cargó. */
	times: number;
}

export interface UserProfile {
	uid: string;
	displayName: string;
	photoURL: string | null;
	bio?: string;
	updatedAt: Date;
}

export interface Friendship {
	id: string;
	user1Id: string;
	user2Id: string;
	status: 'pending' | 'accepted' | 'declined';
	createdAt: Date;
	expiresAt?: Date | null;
}

export interface Notification {
	id: string;
	type: 'tournament_invite';
	recipientId: string;
	senderId: string;
	friendshipId?: string;
	tournamentId: string;
	inviteCode: string;
	tournamentName: string;
	message: string;
	read: boolean;
	createdAt: Date;
	expiresAt: Date; // Auto-expires after 7 days
}