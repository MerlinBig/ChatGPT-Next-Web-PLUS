# 使用 Astral 官方 uv 镜像 —— 自带 uv，比 pip 快 10–100×，layer 缓存友好。
FROM ghcr.io/astral-sh/uv:python3.11-bookworm-slim

WORKDIR /app

ENV UV_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple/
ENV UV_EXTRA_INDEX_URL=https://mirrors.aliyun.com/pypi/simple/
ENV UV_LINK_MODE=copy
ENV UV_HTTP_TIMEOUT=900
ENV UV_CONCURRENT_DOWNLOADS=4
ENV PYTHONUNBUFFERED=1

# 1) 先装服务自身的依赖（FastAPI 等）
COPY requirements.txt ./service-requirements.txt
RUN uv pip install --system --no-cache -r service-requirements.txt

# 2) 装各子服务脚本的依赖（目前只有 kaoqin）。
#    新增服务时，把它的 requirements.txt COPY 进来再 uv pip install 即可。
COPY servers-requirements/ ./servers-requirements/
RUN for f in servers-requirements/*.txt; do \
      [ -f "$f" ] && uv pip install --system --no-cache -r "$f"; \
    done

# 3) 最后拷业务代码 —— 代码改动时不会重装依赖
COPY . .

ENV SCRIPTS_DIR=/scripts
ENV WORK_DIR=/workdir

EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
