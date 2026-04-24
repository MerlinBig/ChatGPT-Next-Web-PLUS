FROM python:3.11-slim

WORKDIR /app

ENV PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple/
ENV PIP_DISABLE_PIP_VERSION_CHECK=1

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py ./

# /scripts is mounted (original 实验表格/) read-only
# /workdir holds uploads + per-job configs + outputs
ENV SCRIPTS_DIR=/scripts
ENV WORK_DIR=/workdir

EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
