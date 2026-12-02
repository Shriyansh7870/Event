# Database. Its data is stored in the mongo-data volume, not in the image.
FROM mongo:7
# Runs only once, when the database is empty.
COPY init/ /docker-entrypoint-initdb.d/
# 127.0.0.1 would also answer during first-time setup, so check the container's own address.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
  CMD mongosh --quiet --host "$(hostname)" --eval "db.adminCommand('ping').ok" || exit 1
