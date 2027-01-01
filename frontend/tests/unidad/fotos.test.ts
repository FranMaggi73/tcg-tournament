import { expect, it } from 'vitest';
import { fotoPermitida, fotoVisible } from '$lib/fotos';

it('solo se muestran fotos de Google; con cualquier otra la pantalla usa la inicial', () => {
	const google = 'https://lh3.googleusercontent.com/a/x=s96-c';
	expect(fotoVisible(google)).toBe(google);
	for (const otra of [null, undefined, '', 5, 'http://lh3.googleusercontent.com/a', 'https://otro.com/x.jpg', 'https://lh3.googleusercontent.com.otro.com/a', 'https://lh3.googleusercontent.com@otro.com/a', google + 'a'.repeat(2000)]) {
		expect(fotoVisible(otra)).toBeNull();
		expect(fotoPermitida(otra)).toBe(false);
	}
});
