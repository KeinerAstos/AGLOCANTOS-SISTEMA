@echo off
cd /d %~dp0
python -m uvicorn servicio.app:app --host 0.0.0.0 --port 8000
