import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyCLVU2WP_l_cuDr4kyR6ZimGtpAnklui1Q",
  authDomain: "premium-hub-c67dc.firebaseapp.com",
  projectId: "premium-hub-c67dc",
  storageBucket: "premium-hub-c67dc.firebasestorage.app",
  messagingSenderId: "273006645991",
  appId: "1:273006645991:web:06be7df9a7b8afe4c44842",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// Keep users signed in across refreshes and browser restarts until they explicitly sign out
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn("Could not enable local auth persistence:", err?.message || err);
});

export async function signInWithGoogle() {
  await setPersistence(auth, browserLocalPersistence).catch(() => {});
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}
