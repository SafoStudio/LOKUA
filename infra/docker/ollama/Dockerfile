FROM ollama/ollama

ENV OLLAMA_MODELS=/opt/lokua/models
ENV OLLAMA_NO_CLOUD=1
ENV OLLAMA_NUM_PARALLEL=1
ENV OLLAMA_MAX_QUEUE=8

RUN set -eu; \
    OLLAMA_HOST=127.0.0.1:11434 ollama serve & \
    server=$!; \
    trap 'kill "$server" 2>/dev/null || true' EXIT; \
    for attempt in $(seq 1 30); do \
      if ollama list >/dev/null 2>&1; then break; fi; \
      sleep 1; \
    done; \
    ollama pull qwen3:1.7b-q4_K_M
