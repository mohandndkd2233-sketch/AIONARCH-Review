import { db } from "./firebase-config.js";

import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

export async function createUserProfile(user) {
  if (!user || !user.uid || !user.email) {
    throw new Error("بيانات الحساب غير مكتملة");
  }

  const userRef = doc(db, "users", user.uid);

  await setDoc(userRef, {
    uid: user.uid,
    name: String(user.displayName || user.name || "").trim(),
    email: user.email,
    status: "pending",
    createdAt: serverTimestamp(),
    activatedAt: null
  });

  return true;
}

export async function getUserProfile(uid) {
  if (!uid) {
    throw new Error("معرف الحساب غير موجود");
  }

  const userRef = doc(db, "users", uid);
  const snapshot = await getDoc(userRef);

  if (!snapshot.exists()) {
    return null;
  }

  return snapshot.data();
}

export function isAccountActive(profile) {
  return !!profile && profile.status === "active";
}
