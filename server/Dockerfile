FROM golang:1.24-alpine AS builder

WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/drendor ./cmd/drendor

FROM alpine:3.20

RUN apk add --no-cache ca-certificates tzdata && \
    mkdir -p /app/data

WORKDIR /app
COPY --from=builder /out/drendor /app/drendor

ENV PORT=18095
ENV DATA_DIR=/app/data

EXPOSE 18095

ENTRYPOINT ["/app/drendor"]
