import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// Firebase configuration provided by the user
const firebaseConfig = {
  apiKey: 'AIzaSyD6WQnfbZc8ntLFRzIuEtajQUsvPl63_Vw',
  authDomain: 'pong-efeifwn.firebaseapp.com',
  projectId: 'pong-efeifwn',
  storageBucket: 'pong-efeifwn.firebasestorage.app',
  messagingSenderId: '486814631238',
  appId: '1:486814631238:web:1578be41ffb39d2ba3d147',
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const provider = new GoogleAuthProvider()
export const db = getFirestore(app)

