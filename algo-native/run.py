import os
import uvicorn


if __name__ == "__main__":
    host = os.getenv("ALGO_BIND_HOST", "127.0.0.1")
    port = int(os.getenv("ALGO_BIND_PORT", "8787"))
    uvicorn.run("algo_native.inference:app", host=host, port=port, workers=1, log_level="info")
