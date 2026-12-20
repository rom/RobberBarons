# Robber Barons container image: static binary on distroless, non-root,
# read-only root file system friendly. Build from the repository root:
#
#   docker build -f deploy/docker/Dockerfile -t robberbarons .
#   docker run --rm -p 8095:8095 --read-only --cap-drop ALL \
#     --security-opt no-new-privileges -v robberbarons-data:/data robberbarons
#
# The game's own sandbox (Landlock, seccomp) stacks on top of Docker's.
FROM golang:1.24 AS build
WORKDIR /src
COPY go.mod ./
RUN go mod download
COPY . .
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=${VERSION}" \
      -o /out/robberbarons ./cmd/robberbarons \
 && mkdir -p /out/data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/robberbarons /usr/local/bin/robberbarons
COPY --from=build --chown=nonroot:nonroot /out/data /data
USER nonroot:nonroot
EXPOSE 8095
VOLUME ["/data"]
ENV ROBBERBARONS_DATA_DIR=/data \
    ROBBERBARONS_LISTEN=0.0.0.0 \
    ROBBERBARONS_PORT=8095
HEALTHCHECK NONE
ENTRYPOINT ["/usr/local/bin/robberbarons"]
