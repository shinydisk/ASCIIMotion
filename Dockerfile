# Dockerfile — serves ascii-motion as a static site with nginx (unprivileged, port 8080 inside).
# Only the files the browser needs are copied: no node_modules, no tools, no scratch output.
FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chown=nginx:nginx index.html view.html styles.css LICENSE /usr/share/nginx/html/
COPY --chown=nginx:nginx engine/ /usr/share/nginx/html/engine/
COPY --chown=nginx:nginx scenes/ /usr/share/nginx/html/scenes/
COPY --chown=nginx:nginx showroom/ /usr/share/nginx/html/showroom/

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
