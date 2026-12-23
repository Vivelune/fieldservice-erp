FROM mcr.microsoft.com/playwright:v1.66.1-noble

WORKDIR /app

# Copy worker package configuration and lockfile
COPY package.json package-lock.json ./

# Install worker dependencies
RUN npm ci --no-audit --no-fund

# Copy TypeScript configuration and source files
COPY tsconfig.json ./
COPY src ./src

RUN npm run build

ENV NODE_ENV=production

# Start the invoice PDF worker
CMD ["npm", "start"]