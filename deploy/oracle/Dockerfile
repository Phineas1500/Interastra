FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates ffmpeg python3-venv \
 && python3 -m venv /opt/media \
 && /opt/media/bin/pip install --no-cache-dir 'yt-dlp[default]==2026.12.12' \
 && /opt/media/bin/yt-dlp --version && ffmpeg -version >/dev/null \
 && rm -rf /var/lib/apt/lists/*
ENV PATH="/opt/media/bin:${PATH}" HOME=/tmp INTERASTRA_HOME=/data INTERASTRA_HOSTED=1
WORKDIR /app
USER 11003:11003
CMD ["node", "/app/service.mjs"]
