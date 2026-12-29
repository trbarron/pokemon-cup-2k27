# The image that bots run in. src/container.js builds it, and names it after a hash of this folder.
FROM python:3.12.16-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14
COPY requirements.txt /requirements.txt
RUN pip install --no-cache-dir --no-deps --only-binary=:all: --require-hashes --disable-pip-version-check --root-user-action=ignore -r /requirements.txt
