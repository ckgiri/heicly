# Security

heicly makes no network requests with your photos. HEIC files are parsed by libheif compiled to WebAssembly, which runs inside the WebAssembly sandbox.

On a server that accepts uploads, limit the file size, set `maxPixels` to the largest picture you expect, and convert in a worker thread that you can stop.

Report vulnerabilities through [GitHub's private vulnerability reporting](https://github.com/ckgiri/heicly/security/advisories/new). Please do not open a public issue for them.
