// The API gets its own login that can only use its own database.
const { MONGO_APP_DB, MONGO_APP_USER, MONGO_APP_PASSWORD } = process.env;
if (!MONGO_APP_DB || !MONGO_APP_USER || !MONGO_APP_PASSWORD) {
  throw new Error('MONGO_APP_DB, MONGO_APP_USER and MONGO_APP_PASSWORD are required');
}
db.getSiblingDB(MONGO_APP_DB).createUser({
  user: MONGO_APP_USER,
  pwd: MONGO_APP_PASSWORD,
  roles: [{ role: 'readWrite', db: MONGO_APP_DB }],
});
