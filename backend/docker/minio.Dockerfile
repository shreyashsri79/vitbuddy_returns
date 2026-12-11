# The upstream prebuilt community image is no longer publicly pullable.
# Build the upstream security release from its published Go module instead.
FROM golang:1.25-alpine AS build
ENV CGO_ENABLED=0 GOMAXPROCS=2
RUN go install -p 2 github.com/minio/minio@RELEASE.2025-10-15T17-29-55Z \
    && cp /go/pkg/mod/github.com/minio/minio@*/LICENSE /tmp/MINIO-LICENSE

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata && mkdir -p /data
COPY --from=build /go/bin/minio /usr/local/bin/minio
COPY --from=build /tmp/MINIO-LICENSE /licenses/MINIO-LICENSE
EXPOSE 9000 9001
ENTRYPOINT ["minio"]
CMD ["server", "/data", "--console-address", ":9001"]
