FROM node:22-trixie-slim AS build

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl openjdk-21-jdk-headless python3-venv unzip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY .mvn/ .mvn/
COPY mvnw ./
COPY backend/ backend/
COPY web/ web/
COPY ai/requirements.txt ai/

RUN npm --prefix web ci --no-audit --no-fund \
    && npm --prefix web run build \
    && sh ./mvnw -B -ntp -f backend/pom.xml -DskipTests package \
    && install -D -m 644 backend/target/teumsae-app.jar demo/teumsae.jar \
    && touch demo/release.properties

RUN python3 -m venv ai/.venv \
    && ai/.venv/bin/pip install --no-cache-dir -r ai/requirements.txt \
    && printf '%s' "$(sha256sum ai/requirements.txt | cut -d ' ' -f 1)" > ai/.venv/.teumsae-deps

FROM node:22-trixie-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates openjdk-21-jre-headless python3 socat tini \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /app/web/dist/ web/dist/
COPY --from=build /app/demo/ demo/
COPY --from=build /app/ai/.venv/ ai/.venv/
COPY ai/app.py ai/external_provider.py ai/requirements.txt ai/
COPY scripts/demo.mjs scripts/demo.mjs

USER node
EXPOSE 8080

# Keep the demo launcher on loopback and forward the hosting platform's HTTP port.
ENTRYPOINT ["/usr/bin/tini", "-g", "--"]
CMD ["bash", "-c", "node scripts/demo.mjs & socat TCP4-LISTEN:8080,bind=0.0.0.0,reuseaddr,fork TCP4:127.0.0.1:4173 & wait -n"]
