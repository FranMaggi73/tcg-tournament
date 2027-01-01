import { initializeApp, getApps, getApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
	connectFirestoreEmulator,
	initializeFirestore,
	persistentLocalCache,
	persistentMultipleTabManager
} from 'firebase/firestore';
import {
	PUBLIC_FIREBASE_API_KEY,
	PUBLIC_FIREBASE_AUTH_DOMAIN,
	PUBLIC_FIREBASE_PROJECT_ID,
	PUBLIC_FIREBASE_STORAGE_BUCKET,
	PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
	PUBLIC_FIREBASE_APP_ID
} from '$env/static/public';

const firebaseConfig = {
	apiKey: PUBLIC_FIREBASE_API_KEY,
	authDomain: PUBLIC_FIREBASE_AUTH_DOMAIN,
	projectId: PUBLIC_FIREBASE_PROJECT_ID,
	storageBucket: PUBLIC_FIREBASE_STORAGE_BUCKET,
	messagingSenderId: PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
	appId: PUBLIC_FIREBASE_APP_ID
};

// Initialize Firebase only once
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);

// FIX F6: persistentLocalCache con multi-tab manager reemplaza a
// enableIndexedDbPersistence (deprecada). Los documentos ya leídos se sirven
// desde IndexedDB en futuras navegaciones sin cobrar reads a Firestore.
// persistentMultipleTabManager coordina el caché entre tabs abiertos.
const db = initializeFirestore(app, {
	localCache: persistentLocalCache({
		tabManager: persistentMultipleTabManager()
	})
});

// Prueba local: `npm run dev:local`. Solo habla con los emuladores de esta computadora.
if (import.meta.env.MODE === 'emulador') {
	connectAuthEmulator(auth, 'http://127.0.0.1:9399', { disableWarnings: true });
	connectFirestoreEmulator(db, '127.0.0.1', 8399);
}

export { auth, db };