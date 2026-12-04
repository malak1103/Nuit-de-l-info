import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });
const { saveStore, store } = await import("../data/store.js");

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run admin:promote -- adresse@example.com");
  process.exitCode = 1;
} else {
  const user = store.users.find((entry) => entry.email.toLowerCase() === email);
  if (!user) {
    console.error("Aucun compte ne correspond a cette adresse. Creez d'abord le compte depuis l'application.");
    process.exitCode = 1;
  } else if (user.status !== "active") {
    console.error("Le compte doit etre actif avant de devenir administrateur.");
    process.exitCode = 1;
  } else {
    user.role = "admin";
    user.updatedAt = new Date().toISOString();
    saveStore();
    console.log(`Role administrateur attribue a ${user.email}. Redemarrez le serveur pour appliquer le changement.`);
  }
}
