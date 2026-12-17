// Solo para emuladores previamente cargados con una copia autorizada y desidentificada.
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
const out = resolve(process.argv[2] || ".");
if (
  !out.startsWith("/tmp/") ||
  !["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST"].every((k) =>
    /^127\.0\.0\.1:\d+$/.test(process.env[k] || ""),
  )
)
  throw Error("Se requieren emuladores locales y destino nuevo en /tmp");
const app = initializeApp({ projectId: "demo-se-renta" });
const db = getFirestore(app);
const users = [],
  reports = [],
  votes = [];
let token;
do {
  const page = await getAuth(app).listUsers(1000, token);
  for (const account of page.users) {
    const p = (await db.collection("users").doc(account.uid).get()).data();
    users.push({
      uid: account.uid,
      google: account.providerData.find((x) => x.providerId === "google.com")
        ?.uid,
      verified: account.emailVerified,
      suspended: account.disabled || !p || (p.status ?? "active") !== "active",
      legacyScore: p?.reputationScore,
    });
  }
  token = page.pageToken;
} while (token);
const iso = (t) => t?.toDate?.().toISOString() ?? t;
for (const doc of (await db.collection("reports").get()).docs) {
  const r = doc.data();
  reports.push({
    id: doc.id,
    author: r.createdBy,
    lat: r.location?.lat,
    lng: r.location?.lng,
    price: r.price,
    description: r.description,
    hasImage: !!r.imageUrl,
    hasPhone: !!r.phone,
    active: r.status === "active",
    created: iso(r.createdAt),
    expires: iso(r.expiresAt),
    counts: [
      r.confirmations,
      r.possibleFraudVotes,
      r.inactiveVotes,
      r.fraudVotes,
    ],
  });
  for (const v of (await doc.ref.collection("votes").get()).docs) {
    const data = v.data();
    if (data.userId !== v.id) throw Error("Identidad de voto inconsistente");
    votes.push({
      report: doc.id,
      uid: v.id,
      kind: data.voteType,
      updated: iso(data.updatedAt),
    });
  }
}
const bytes = JSON.stringify({ users, reports, votes });
await writeFile(out, bytes, { flag: "wx", mode: 0o600 });
console.log({
  users: users.length,
  reports: reports.length,
  votes: votes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
});
