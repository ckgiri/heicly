# Changelog

## Unreleased

- An empty `--out` is now an error. Before, the results went to the current folder.

## 1.0.1

- Fixed dull colors: JPEG and PNG files now get the ICC color profile of the photo. iPhone photos use Display P3 colors, and 1.0.0 left out the profile that says so.
- `decode` and `decodeAll` also return the profile, as `icc`.

## 1.0.0

First release.

- `convert`, `convertAll`, `decode`, `decodeAll` and `isHeic` for browsers and Node.js.
- `heicly` command for files and folders.
- `heicly/heic2any` and `heicly/heic-convert`, which take the options of those packages.
