import { initializeApp } from "firebase/app";
import {
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPopup,
  signInWithPhoneNumber,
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
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
const googleProvider = new GoogleAuthProvider();

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export function normalizePhoneNumber(raw = "") {
  const cleaned = String(raw).replace(/[\s\-()]/g, "");
  if (cleaned.startsWith("+")) return cleaned;
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return `+${digits}`;
}

export async function sendPhoneOtp(rawPhone, containerId = "ph-recaptcha-container") {
  const phone = normalizePhoneNumber(rawPhone);
  if (window.__phRecaptcha) {
    try {
      window.__phRecaptcha.clear();
    } catch {}
    window.__phRecaptcha = null;
  }
  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: "invisible",
  });
  window.__phRecaptcha = verifier;
  const confirmation = await signInWithPhoneNumber(auth, phone, verifier);
  return { confirmation, phone };
}

export async function verifyPhoneOtp(confirmation, code) {
  const result = await confirmation.confirm(String(code || "").trim());
  if (window.__phRecaptcha) {
    try {
      window.__phRecaptcha.clear();
    } catch {}
    window.__phRecaptcha = null;
  }
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}
