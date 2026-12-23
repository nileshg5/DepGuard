import mongoose from 'mongoose';

const CONNECTED_STATE = 1;

export async function connectDb(uri) {
  await mongoose.connect(uri);
}

export function isDbConnected() {
  return mongoose.connection.readyState === CONNECTED_STATE;
}
