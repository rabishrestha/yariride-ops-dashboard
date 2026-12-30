import crypto from "node:crypto";
import readline from "node:readline";

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

function printOutput(password) {
  if (!password || password.length < 8) {
    console.error("Warning: password is shorter than 8 characters.");
  }
  const passwordHash = hashPassword(password);
  const authSecret = crypto.randomBytes(32).toString("hex");
  console.log("");
  console.log("Add these lines to your .env.local (or hosting environment variables):");
  console.log("");
  console.log(`DASHBOARD_PASSWORD_HASH=${passwordHash}`);
  console.log(`AUTH_SECRET=${authSecret}`);
  console.log("# Optional: require a username on the login form");
  console.log("# DASHBOARD_USERNAME=admin");
  console.log("");
}

const argPassword = process.argv[2];
if (argPassword) {
  printOutput(argPassword);
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  rl.question("Enter dashboard password to hash: ", (answer) => {
    rl.close();
    if (!answer) {
      console.error("Password cannot be empty.");
      process.exit(1);
    }
    printOutput(answer);
  });
}
