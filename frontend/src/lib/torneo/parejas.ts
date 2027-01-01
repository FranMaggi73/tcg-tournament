/**
 * Arma parejas entre una cantidad par de personas gastando lo menos posible en total.
 *
 * Es el algoritmo de Edmonds para emparejar en un grafo cualquiera (con «flores»), en su versión de n³.
 * Siempre encuentra la mejor combinación, no una aproximada. `cost` tiene que ser simétrico y dar enteros desde 0.
 * Devuelve, para cada posición, con quién quedó.
 */
export function cheapestPairs(n: number, cost: (a: number, b: number) => number): number[] {
	if (n === 0) return [];
	// Adentro se numera desde 1 (0 es «nadie»), y se busca el mayor peso en lugar del menor costo.
	const size = 2 * n + 1;
	const costs = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => (a === b ? 0 : cost(a, b))));
	const highest = Math.max(...costs.flat());
	// Con este piso, dejar a alguien sin pareja nunca conviene.
	const floor = highest * (n / 2) + 1;
	const weight = (a: number, b: number) => floor + highest - costs[a - 1][b - 1];

	// La mejor arista entre dos nodos: qué personas une. Los nodos mayores que n son flores: grupos impares contraídos.
	const from = Array.from({ length: size }, () => new Int32Array(size));
	const to = Array.from({ length: size }, () => new Int32Array(size));
	const owner = Array.from({ length: size }, () => new Int32Array(n + 1));
	const petals: number[][] = Array.from({ length: size }, () => []);
	const label = new Float64Array(size);
	const mate = new Int32Array(size);
	const slack = new Int32Array(size);
	const top = new Int32Array(size);
	const parent = new Int32Array(size);
	const side = new Int8Array(size); // -1 sin visitar, 0 externo, 1 interno
	const seen = new Int32Array(size);
	let nodes = n;
	let visit = 0;
	let queue: number[] = [];

	const gap = (u: number, v: number) => {
		const a = from[u][v];
		const b = to[u][v];
		return label[a] + label[b] - 2 * weight(a, b);
	};
	const updateSlack = (u: number, x: number) => {
		if (!slack[x] || gap(u, x) < gap(slack[x], x)) slack[x] = u;
	};
	const setSlack = (x: number) => {
		slack[x] = 0;
		for (let u = 1; u <= n; u++) if (from[u][x] && top[u] !== x && side[top[u]] === 0) updateSlack(u, x);
	};
	const enqueue = (x: number) => {
		if (x <= n) queue.push(x);
		else petals[x].forEach(enqueue);
	};
	const setTop = (x: number, b: number) => {
		top[x] = b;
		if (x > n) for (const p of petals[x]) setTop(p, b);
	};
	/** Posición del pétalo, girando la flor si hace falta para que el camino hasta él sea par. */
	const evenPosition = (b: number, petal: number) => {
		const at = petals[b].indexOf(petal);
		if (at % 2 === 0) return at;
		petals[b] = [petals[b][0], ...petals[b].slice(1).reverse()];
		return petals[b].length - at;
	};
	const setMate = (u: number, v: number) => {
		mate[u] = to[u][v];
		if (u <= n) return;
		const petal = owner[u][from[u][v]];
		const at = evenPosition(u, petal);
		for (let i = 0; i < at; i++) setMate(petals[u][i], petals[u][i ^ 1]);
		setMate(petal, v);
		petals[u] = [...petals[u].slice(at), ...petals[u].slice(0, at)];
	};
	const augment = (u: number, v: number) => {
		for (;;) {
			const next = top[mate[u]];
			setMate(u, v);
			if (!next) return;
			setMate(next, top[parent[next]]);
			u = top[parent[next]];
			v = next;
		}
	};
	const commonAncestor = (u: number, v: number) => {
		visit++;
		while (u || v) {
			if (u) {
				if (seen[u] === visit) return u;
				seen[u] = visit;
				u = top[mate[u]];
				if (u) u = top[parent[u]];
			}
			[u, v] = [v, u];
		}
		return 0;
	};
	const addBlossom = (u: number, ancestor: number, v: number) => {
		let b = n + 1;
		while (b <= nodes && top[b]) b++;
		if (b > nodes) nodes++;
		label[b] = 0;
		side[b] = 0;
		mate[b] = mate[ancestor];
		const branch = (start: number) => {
			const path: number[] = [];
			for (let x = start; x !== ancestor; ) {
				const y = top[mate[x]];
				path.push(x, y);
				enqueue(y);
				x = top[parent[y]];
			}
			return path;
		};
		petals[b] = [ancestor, ...branch(u).reverse(), ...branch(v)];
		setTop(b, b);
		for (let x = 1; x <= nodes; x++) from[b][x] = from[x][b] = 0;
		owner[b].fill(0);
		for (const p of petals[b]) {
			for (let x = 1; x <= nodes; x++) {
				if (!from[p][x] || (from[b][x] && gap(p, x) >= gap(b, x))) continue;
				from[b][x] = to[x][b] = from[p][x];
				to[b][x] = from[x][b] = to[p][x];
			}
			for (let x = 1; x <= n; x++) if (owner[p][x]) owner[b][x] = p;
		}
		setSlack(b);
	};
	const expandBlossom = (b: number) => {
		for (const p of petals[b]) setTop(p, p);
		const entry = owner[b][from[b][parent[b]]];
		const at = evenPosition(b, entry);
		for (let i = 0; i < at; i += 2) {
			const inner = petals[b][i];
			const outer = petals[b][i + 1];
			parent[inner] = from[outer][inner];
			side[inner] = 1;
			side[outer] = 0;
			slack[inner] = 0;
			setSlack(outer);
			enqueue(outer);
		}
		side[entry] = 1;
		parent[entry] = parent[b];
		for (const p of petals[b].slice(at + 1)) {
			side[p] = -1;
			setSlack(p);
		}
		top[b] = 0;
	};
	/** Usa una arista sin holgura. Devuelve si con eso se sumó una pareja. */
	const useEdge = (x: number, y: number) => {
		const a = from[x][y];
		const u = top[a];
		const v = top[to[x][y]];
		if (side[v] === -1) {
			parent[v] = a;
			side[v] = 1;
			const next = top[mate[v]];
			slack[v] = slack[next] = 0;
			side[next] = 0;
			enqueue(next);
		} else if (side[v] === 0) {
			const ancestor = commonAncestor(u, v);
			if (!ancestor) {
				augment(u, v);
				augment(v, u);
				return true;
			}
			addBlossom(u, ancestor, v);
		}
		return false;
	};
	const addPair = () => {
		side.fill(-1);
		slack.fill(0);
		queue = [];
		for (let x = 1; x <= nodes; x++) {
			if (top[x] !== x || mate[x]) continue;
			parent[x] = 0;
			side[x] = 0;
			enqueue(x);
		}
		if (queue.length === 0) return false;
		for (;;) {
			for (let head = 0; head < queue.length; head++) {
				const u = queue[head];
				if (side[top[u]] === 1) continue;
				for (let v = 1; v <= n; v++) {
					if (!from[u][v] || top[u] === top[v]) continue;
					if (gap(u, v) > 0) updateSlack(u, top[v]);
					else if (useEdge(u, v)) return true;
				}
			}
			queue = [];
			let step = Infinity;
			for (let x = 1; x <= nodes; x++) {
				if (top[x] !== x) continue;
				if (x > n && side[x] === 1) step = Math.min(step, label[x] / 2);
				if (slack[x] && side[x] !== 1) step = Math.min(step, gap(slack[x], x) / (side[x] === 0 ? 2 : 1));
			}
			for (let u = 1; u <= n; u++) {
				if (side[top[u]] === 0) label[u] -= step;
				else if (side[top[u]] === 1) label[u] += step;
			}
			for (let b = n + 1; b <= nodes; b++) {
				if (top[b] !== b) continue;
				if (side[b] === 0) label[b] += 2 * step;
				else if (side[b] === 1) label[b] -= 2 * step;
			}
			for (let x = 1; x <= nodes; x++) {
				if (top[x] === x && slack[x] && top[slack[x]] !== x && gap(slack[x], x) === 0 && useEdge(slack[x], x)) return true;
			}
			for (let b = n + 1; b <= nodes; b++) if (top[b] === b && side[b] === 1 && label[b] === 0) expandBlossom(b);
		}
	};

	for (let u = 1; u <= n; u++) {
		top[u] = u;
		owner[u][u] = u;
		label[u] = floor + highest;
		for (let v = 1; v <= n; v++) {
			if (u === v) continue;
			from[u][v] = u;
			to[u][v] = v;
		}
	}
	for (let pairs = 0; pairs < n / 2; pairs++) addPair();
	return Array.from({ length: n }, (_, i) => mate[i + 1] - 1);
}
