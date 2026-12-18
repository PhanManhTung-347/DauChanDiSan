FROM node:24-alpine
RUN npm install --global --omit=optional --no-audit --no-fund firebase-tools@16.0.1
WORKDIR /home/node
COPY firebase.json ./
USER node
ENV CI=true FIREBASE_CLI_DISABLE_UPDATE_CHECK=true
CMD ["firebase", "emulators:start", "--only", "auth", "--project", "demo-dcds", "--config", "firebase.json"]
