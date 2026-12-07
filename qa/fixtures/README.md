# Browser QA fixtures

These synthetic files contain sample data only. Coordinates use a top-left origin and zero-based pixels. PDF page numbers start at 1.

| Fixture | Known properties and checks |
| --- | --- |
| [rgba-grid.png](rgba-grid.png) | 480 × 320 RGBA. Sample pixels at (10, 10), (300, 10), (10, 250), and (450, 250) are respectively `32,90,214,255`, `229,94,37,255`, `28,143,102,128`, and `0,0,0,0`. Use for transparent export, crop, rotate, resize, and compression. A clockwise 90° turn produces 320 × 480. |
| [color-chart.jpg](color-chart.jpg) | 640 × 360 RGB. Blue, orange, green, and violet swatches run left to right above a grayscale ramp. Use with the PNG for batch tools and a mixed-image PDF. |
| [workshop.pdf](workshop.pdf) | Three labeled pages. Blue portrait 612 × 792 pt, orange landscape 792 × 612 pt, and green square 540 × 540 pt. At 72 DPI, exported pixel dimensions equal the point dimensions. |
| [appendix.pdf](appendix.pdf) | One 420 × 595 pt violet portrait page. A merge after the workshop gives four pages with the violet page last. |
| [project.json](project.json) | Valid nested object with escaped line breaks and quotes, accented text, emoji, false, zero, a negative decimal, null, and an empty array. Formatting and minifying should preserve all values. |
| [invalid.json](invalid.json) | Missing the array's closing bracket. A validator should report an error. |
| [inventory.csv](inventory.csv) | Four columns and three data rows. Includes a quoted comma, escaped quotes, Unicode, an empty cell, and a quoted multiline cell. |
| [tone.wav](tone.wav) | 2 seconds, stereo, 44.1 kHz PCM at 16 bits. Left is 440 Hz, right is 660 Hz. |
| [test-pattern.mp4](test-pattern.mp4) | Moving 320 × 180 test pattern at 24 fps with 2 seconds of H.264 and stereo AAC. |
| [test-pattern.webm](test-pattern.webm) | Same pattern at 320 × 180 and 24 fps. VP9 with stereo Opus, about 2 seconds. |
