# Built from the repository root: the workspace needs its deno.json, deno.lock and every member.
FROM denoland/deno:2.9.9

WORKDIR /app
COPY --chown=deno:deno . .
USER deno
RUN deno install --frozen && deno cache api/src/main.ts

CMD ["deno", "run", "--allow-net", "--allow-env", "api/src/main.ts"]
