# Build the checked-out Redlibe revision with the repository lockfile.
ARG RUST_BUILDER_VERSION=slim-bookworm
FROM rust:${RUST_BUILDER_VERSION} AS build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential ca-certificates pkg-config && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY Cargo.toml Cargo.lock build.rs ./
COPY src ./src
COPY static ./static
COPY templates ./templates
ARG REDLIBE_REVISION=dev
RUN REDLIBE_REVISION="$REDLIBE_REVISION" cargo build --release --locked --bin redlib

FROM debian:bookworm-slim
ARG REDLIBE_REVISION=dev
LABEL org.opencontainers.image.source="https://github.com/snapetech-org/redlibe" \
      org.opencontainers.image.title="Redlibe" org.opencontainers.image.revision="$REDLIBE_REVISION"
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates wget && rm -rf /var/lib/apt/lists/* && \
    useradd --create-home --uid 10001 --shell /usr/sbin/nologin redlib
COPY --from=build /src/target/release/redlib /usr/local/bin/redlib
USER redlib
WORKDIR /home/redlib
EXPOSE 8080
HEALTHCHECK --interval=1m --timeout=4s --start-period=10s --retries=3 CMD wget -q -O /dev/null --tries=1 http://127.0.0.1:8080/settings || exit 1
CMD ["redlib", "--address", "0.0.0.0", "--port", "8080"]
