import mongoose from "mongoose";

export async function openDatabase() {
  const url = process.env.MONGODB_URI;
  if (!url) throw new Error("Set MONGODB_URI for the runtime");
  const connection = await mongoose
    .createConnection(url, { autoIndex: false })
    .asPromise();
  const notes = connection.model(
    "Note",
    new mongoose.Schema({
      id: { type: String, required: true, unique: true },
      body: { type: String, required: true },
    }),
  );
  return { connection, notes };
}
