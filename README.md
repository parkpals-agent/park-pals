# Park Pals

A 2-4 player co-op platformer for phones: cats and dogs roped together in a park.
One Python 3 file, standard library only, no build step.

`catpark.py` serves the whole thing from one process: the client, the icons, the
web app manifest, the service worker, and the `/api/` room endpoints. Room state
lives in that process's memory, so it needs one long-lived instance, not a
serverless platform.

## Run it

```
python3 catpark.py
```

It listens on `$PORT` (default 8000) on `0.0.0.0` and writes nothing to disk.
Open the URL on the phones, tap "Create room" on one, type the 4-letter code on
the others.

Voice chat is WebRTC peer-to-peer with Google's public STUN server; the server
only relays signalling. Browsers only allow the mic on https or localhost.

## Deploy

Any host that runs a long-lived Python process works. On Render: a Web Service,
runtime Python, build command `pip install -r requirements.txt`, start command
`python catpark.py`, plan Free.
