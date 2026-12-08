# Third-party notices

## Slice OS's server kit

`vendor/slice-server/index.ts` is a copy, unchanged, of `platform/src/app-shape/server/index.ts` from [sliceconsultingsu/slice-launcher](https://github.com/sliceconsultingsu/slice-launcher) at commit `1dce29b` (December 7, 2026).

It is what an app's `server.ts` imports as `@slice/server`. Slice OS puts its own copy in front of the app's server code when it builds the app, so this copy is never published. It is here so the tests and the local preview can run `app/server.ts` (see `scripts/local-slice.mjs`).

To update it: copy the file again from Slice OS, change the commit above, and run `npm test`.

License: MIT.

```text
MIT License

Copyright (c) 2026 Slice Consulting

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
