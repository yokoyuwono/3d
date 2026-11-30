# Upscaling models

ONNX versions of the Real-ESRGAN models, made with `tools/ncnn2onnx.py` from the
official ncnn releases. Weights are stored as float16 (as in the ncnn files) and
cast to float32 inside the graph. Checked against ncnn on CPU: largest
difference below 0.00001 on a 0..1 scale.

| File | Network | Source of the ncnn files |
|---|---|---|
| `realesrgan-x4plus.onnx` | RRDBNet, 23 blocks (RealESRGAN_x4plus) | PyPI `realesrgan-ncnn-py` 2.0.0 (BSD-3-Clause) |
| `realesrgan-x4plus-anime.onnx` | RRDBNet, 6 blocks (RealESRGAN_x4plus_anime_6B) | PyPI `realesrgan-ncnn-py` 2.0.0 (BSD-3-Clause) |
| `realesrgan-x4fast.onnx` | SRVGGNetCompact, 32 convs, PReLU (Real-ESRGAN general model) | npm `upscayl-node` 3.1.1 (the package's code is AGPL-3.0; the weights are Real-ESRGAN's) |

Input `input`: float32 `[1, 3, H, W]`, RGB in 0..1. Output `output`: `[1, 3, 4H, 4W]`.

Real-ESRGAN: https://github.com/xinntao/Real-ESRGAN

```
BSD 3-Clause License

Copyright (c) 2021, Xintao Wang
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
