FROM nginx@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3
LABEL org.opencontainers.image.title="ASA Robotics Studio" org.opencontainers.image.version="24.0.0" org.opencontainers.image.revision="a78241b344da053aeee7b893f5c2ac236753a653" org.opencontainers.image.source="https://github.com/spikeal8-maker/asa-robotics-studio"
COPY nginx.conf /etc/nginx/nginx.conf
COPY site/index.html site/index.html.gz /usr/share/nginx/html/
USER nginx
EXPOSE 8080
ENTRYPOINT ["nginx","-g","daemon off;"]
