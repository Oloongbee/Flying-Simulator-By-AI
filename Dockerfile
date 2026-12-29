FROM node:24-slim AS build
WORKDIR /app
# 依赖单独一层，只改源码时不用重新下载。
COPY package.json package-lock.json ./
# 锁文件里的下载地址可能指向别的镜像源，统一改从 npm 官方源下载；校验值不变。
RUN npm ci --replace-registry-host=always
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.28-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
