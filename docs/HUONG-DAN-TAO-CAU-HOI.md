# Hướng dẫn tạo câu hỏi và cú pháp

Tài liệu dành cho giáo viên soạn đề trong ViExam. Nội dung câu hỏi, đáp án và các ý được lưu dưới dạng văn bản có hỗ trợ **Markdown nhẹ** và **công thức toán**, nên có thể xuống dòng, in đậm/nghiêng, chèn mã, bảng và công thức ngay trong ô nhập.

## Mục lục

1. [Ba phần của đề](#1-ba-phần-của-đề)
2. [Tạo đề và thêm câu hỏi](#2-tạo-đề-và-thêm-câu-hỏi)
3. [Cú pháp nội dung (Markdown nhẹ)](#3-cú-pháp-nội-dung-markdown-nhẹ)
4. [Nhập câu hỏi từ Word/Text](#4-nhập-câu-hỏi-từ-wordtext)
5. [Câu hỏi SQL](#5-câu-hỏi-sql)
6. [Giới hạn dữ liệu cần biết](#6-giới-hạn-dữ-liệu-cần-biết)
7. [Lỗi thường gặp](#7-lỗi-thường-gặp)
8. [Ví dụ tổng hợp](#8-ví-dụ-tổng-hợp)

## 1. Ba phần của đề

| Phần | Dạng câu hỏi | Cách nhập đáp án | Điểm |
| :--- | :--- | :--- | :--- |
| I | Trắc nghiệm một đáp án, giao diện có 4 lựa chọn A–D | Chọn radio ở đáp án đúng | Điểm từng câu, hoặc nhập điểm phần rồi bấm **Chia đều** |
| II | Đúng/Sai, mỗi câu có đúng 4 ý | Chọn **Đúng** hoặc **Sai** cho từng ý | Bốn mức điểm theo số ý đúng (1, 2, 3, 4 ý) |
| III | Trả lời ngắn bằng 4 ô ký tự | Nhập tối đa 4 ký tự vào 4 ô | Điểm từng câu |

- Phần II dùng thang điểm chung ở đầu phần: điểm khi đúng 1 ý, 2 ý, 3 ý và 4 ý. Các mức phải tăng hoặc giữ nguyên, và mức 4/4 phải lớn hơn 0.
- Điểm phần chỉ là công cụ chia đều vào điểm từng câu; hệ thống không lưu một điểm phần riêng.
- Phần III: ô 1 nhận dấu `-` hoặc 0–9; ô 2–3 nhận dấu `,` hoặc 0–9; ô 4 nhận 0–9. Đáp án phải có 1–4 ký tự và chứa ít nhất một chữ số.

## 2. Tạo đề và thêm câu hỏi

### 2.1. Tạo đề

1. Vào **Giáo viên → Đề thi → Tạo đề thi**.
2. Nhập tên đề, môn học và chọn lớp. Có thể lưu đề khi chưa gán lớp rồi gán sau.
3. Đặt **thời gian mở**, **thời gian đóng** (để trống nếu không giới hạn), **thời lượng** và **số lượt làm tối đa** (`0` = không giới hạn).
4. Bật/tắt **Trộn câu hỏi**, **Trộn đáp án**, **Công bố điểm**.
5. Chọn **Đề cố định** để tự soạn từng câu, hoặc **Rút từ ngân hàng** để sinh đề theo ma trận.

### 2.2. Thêm câu hỏi vào đề cố định

1. Trong mỗi phần, bấm **Thêm câu** (hoặc **Thêm câu hỏi vào phần X** khi phần đang trống).
2. Nhập **nội dung câu hỏi**. Ô này giữ nguyên xuống dòng và hỗ trợ cú pháp ở mục 3.
3. Thêm **ảnh minh họa** nếu cần: chọn file JPG/PNG/WebP tối đa 8 MB, hoặc dán ảnh (Ctrl+V) vào ô nội dung.
4. Nhập đáp án:
   - Phần I: nhập 4 đáp án A–D và chọn radio đáp án đúng.
   - Phần II: nhập nội dung 4 ý và chọn Đúng/Sai cho từng ý.
   - Phần III: nhập đáp án vào 4 ô.
5. Nhập điểm câu (trừ Phần II dùng thang điểm chung), hoặc nhập điểm phần rồi bấm **Chia đều**.
6. Dùng bảng số câu bên cạnh để nhảy nhanh tới câu; bấm **Lưu đề** khi tạo mới hoặc **Lưu thay đổi** khi sửa đề.

Mã ca thi 6 ký tự được tạo tự động sau khi lưu đề. Khi đang có học sinh làm bài, câu hỏi bị khóa nhưng vẫn sửa được cấu hình đề (tên, thời gian, thời lượng, số lượt, thang điểm Đúng/Sai, lớp, mô tả, tùy chọn).

### 2.3. Nhập từ Word/Text hoặc ngân hàng câu hỏi

- Trong trang soạn đề cố định, bấm **Nhập Word/Text** để tải file `.docx`/`.txt` hoặc dán văn bản, xem trước rồi thêm các câu hợp lệ.
- Trong **Ngân hàng câu hỏi**, thêm câu thủ công hoặc nhập Word/TXT. Mỗi câu nên có dòng `Mức độ: NB`, `TH`, `VD` hoặc `VDC`; câu thiếu mức độ dùng mức chọn trong cửa sổ nhập.
- Định dạng nhận diện chi tiết ở mục 4.

### 2.4. Rút ngẫu nhiên theo nhóm

Chỉ dùng khi chọn **Rút từ ngân hàng**:

1. Mỗi câu trong ngân hàng cần có **Nhóm**, ví dụ `Bài 9–14`, `Bài 1–8`. Gán trong **Sửa câu hỏi** hoặc thêm dòng `Nhóm: Bài 9–14` ngay dưới dòng `Câu N:` khi nhập từ Word/Text.
2. Chọn ngân hàng, bấm **Thêm nhóm bài**.
3. Với mỗi nhóm: đặt tên (ví dụ `Bài 9–14`), chọn các chip nhóm câu hỏi, rồi nhập số câu theo Phần × Mức độ.
4. Có thể dùng nhiều nhóm, nhưng các nhóm phải chọn nhóm câu hỏi **không trùng nhau**. Một nhóm duy nhất để trống nhóm nghĩa là rút từ tất cả.
5. Hệ thống báo nếu nhóm thiếu câu; câu chưa gắn nhóm sẽ không được rút khi dùng nhóm câu hỏi.
6. Nếu muốn tách nhỏ hơn, đặt nhóm theo cụm bài (ví dụ `Bài 9–10`, `Bài 11–14`) thay vì từng bài.

Dùng thống nhất đúng một chuỗi nhóm cho các câu cùng nhóm, ví dụ luôn là `Bài 9–14`. Các cách viết `Bài 9-14` hoặc `Bài 9 – 14` được tính là nhóm khác.

## 3. Cú pháp nội dung (Markdown nhẹ)

Áp dụng cho nội dung câu hỏi, đáp án Phần I và nội dung 4 ý Phần II. Ô nội dung câu hỏi là vùng nhập nhiều dòng; các ô đáp án/ý là ô một dòng nên chỉ nên dùng định dạng trong dòng.

### 3.1. Xuống dòng

- Nhấn Enter để xuống dòng; hệ thống giữ nguyên đúng số dòng.
- Dòng trống tạo khoảng cách giữa các đoạn.

```text
Cho hàm số $y=x^2$.

Tính giá trị tại $x=2$.
```

### 3.2. Định dạng trong dòng

| Cú pháp | Kết quả |
| :--- | :--- |
| `**chữ đậm**` hoặc `__chữ đậm__` | **chữ đậm** |
| `*chữ nghiêng*` hoặc `_chữ nghiêng_` | *chữ nghiêng* |
| `~~chữ gạch~~` | ~~chữ gạch~~ |
| `` `mã` `` | `mã` |

Có thể lồng định dạng và công thức, ví dụ `**giá trị $x=1$**`. Muốn hiển thị đúng ký tự đặc biệt thì thêm dấu `\` phía trước, ví dụ `\*không nghiêng\*`.

### 3.3. Khối mã

Mở bằng ba dấu `` ``` `` (có thể ghi tên ngôn ngữ ngay sau dấu mở) và đóng bằng ba dấu `` ``` ``.

````text
```js
function tong(a, b) {
  return a + b;
}
```
````

Bên trong khối mã, mọi ký tự được giữ nguyên: không xử lý đậm/nghiêng, không nhận diện bảng, không tách dòng thành đáp án. Khối mã chưa đóng sẽ kéo dài tới hết nội dung.

### 3.4. Bảng

Cú pháp bảng kiểu GFM gồm dòng tiêu đề, dòng phân cách và các dòng dữ liệu:

```text
| Khái niệm | Giá trị |
| :--- | ---: |
| Hàm số | $y=x^2$ |
| Nghiệm | **0** |
```

Quy tắc:

- Dòng phân cách phải nằm ngay dưới dòng tiêu đề và có cùng số cột.
- Căn lề: `:---` căn trái, `:---:` căn giữa, `---:` căn phải; không ghi dấu `:` thì mặc định căn trái.
- Ô hỗ trợ `**đậm**`, `*nghiêng*`, `` `mã` `` và công thức `$...$`.
- Cần dấu `|` trong nội dung ô thì gõ `\|`.
- Bảng nằm trong khối mã fenced sẽ hiển thị nguyên văn, không thành bảng.
- Chưa hỗ trợ gộp ô (`colspan`/`rowspan`), nhiều dòng trong một ô hoặc bảng lồng nhau.

### 3.5. Công thức toán

| Cú pháp | Dùng cho |
| :--- | :--- |
| `$x^2 + 1$` hoặc `\(x^2 + 1\)` | Công thức trong dòng |
| `$$x^2 + 1$$` hoặc `\[x^2 + 1\]` | Công thức dạng khối, xuống dòng riêng |

Công thức dùng được trong nội dung câu hỏi, đáp án, các ý và trong ô bảng. Tránh để dấu `$` lẻ vì có thể bị hiểu nhầm là công thức chưa đóng.

### 3.6. Những gì chưa hỗ trợ

- Không nhận HTML thô.
- Chưa hỗ trợ tiêu đề Markdown (`#`), danh sách (`-`, `1.`), link, ảnh chèn bằng Markdown hay chú thích.
- Ảnh minh họa dùng nút tải ảnh của câu hỏi, không dùng cú pháp `![](...)`.

## 4. Nhập câu hỏi từ Word/Text

### 4.1. Định dạng mẫu

```text
Phần I: Trắc nghiệm
Câu 1: Nội dung câu hỏi?
A. Đáp án A
B. Đáp án B
C. Đáp án C
D. Đáp án D
Đáp án đúng: A
Điểm: 1

Phần II: Đúng/Sai
Câu 2: Nội dung câu hỏi?
a) Ý 1
b) Ý 2
c) Ý 3
d) Ý 4
Đáp án: Đ, S, Đ, S
Điểm: 1

Phần III: Trả lời ngắn
Câu 3: Nội dung câu hỏi?
Đáp án: 1,5
Điểm: 2
```

Với ngân hàng câu hỏi, thêm dòng `Nhóm: Bài 9–14` vào từng câu (ngay dưới dòng `Câu N:`) để dùng được tính năng rút theo nhóm. File mẫu đầy đủ: [`docs/mau-nhap-cau-hoi.txt`](mau-nhap-cau-hoi.txt).

### 4.2. Quy tắc nhận diện

- **Phần**: dòng bắt đầu bằng `Phần`, `Phan` hoặc `Part` kèm `I`, `II`, `III` hoặc `1`, `2`, `3`, ví dụ `Phần II: Đúng/Sai`. Tên sau dấu hai chấm chỉ để đọc; tên phần trên giao diện là cố định.
- **Câu hỏi**: `Câu 1:`, `Câu 1.`, `Câu 1)`, `Câu 1 -`, `Question 1`, hoặc `1.`, `1)`, `1/`.
- **Đáp án Phần I**: dòng `A.`, `B.`, `C.`, `D.` (chấp nhận dấu `.`, `)`, `:`, `-`, `/`). Chỉ dùng 4 đáp án A–D; thêm E/F sẽ báo lỗi.
- **Đáp án đúng Phần I**: `Đáp án đúng: A` (hoặc `Đáp án: A`).
- **Đáp án Phần II**: `Đáp án: Đ, S, Đ, S`, đúng 4 giá trị. Chấp nhận `Đ`/`D`/`Đúng`/`True`/`T`/`1` cho đúng và `S`/`Sai`/`False`/`F`/`0` cho sai, ngăn cách bởi dấu phẩy, chấm phẩy, `|` hoặc `/`.
- **Đáp án Phần III**: dòng `Đáp án:` với 1–4 ký tự hợp lệ.
- **Điểm**: `Điểm: 1`, `Diem: 1` hoặc `Points: 1`.
- **Mức độ** (ngân hàng câu hỏi): `Mức độ: NB`, `TH`, `VD`, `VDC` (hoặc `Muc do`, `Level`).
- **Nhóm** (ngân hàng câu hỏi): `Nhóm: Bài 9–14`. Parser vẫn chấp nhận `Chủ đề:`/`Chu de:`/`Topic:` cho file cũ. Dùng để lọc và rút câu theo nhóm.

Các dòng tiếp nối được giữ nguyên xuống dòng; dòng trống cũng được giữ. Khối mã ba dấu `` ``` `` được bảo vệ nên các dòng như `A.` hoặc `Đáp án:` bên trong không bị hiểu là đáp án. Bảng Markdown trong văn bản nguồn được giữ nguyên và hiển thị thành bảng sau khi nhập.

Với câu hỏi SQL, luôn đặt câu lệnh trong khối mã; xem thêm mục 5.

### 4.3. Lưu ý với file Word

Bước đọc file chỉ lấy **văn bản thuần** từ `.docx`. Định dạng của Word (đậm, nghiêng, màu, bảng) không được chuyển thành Markdown. Muốn có định dạng, hãy gõ trực tiếp các ký hiệu như `**đậm**`, `*nghiêng*`, `` `mã` `` hoặc bảng dạng `| ... |` trong file Word. Bảng kẻ trong Word có thể ra dạng văn bản thường, không phải bảng Markdown.

### 4.4. Giới hạn khi nhập

- File `.docx` hoặc `.txt`, tối đa **5 MB**; nội dung văn bản sau khi trích xuất tối đa **200.000 ký tự**.
- Chỉ câu không có lỗi mới được thêm; câu lỗi hiện viền đỏ và danh sách lỗi ở cột xem trước.
- Có thể chọn **Thay thế** các câu hiện có hoặc giữ câu cũ và thêm câu mới vào sau.

### 4.5. Xuất và nhập ngân hàng bằng Excel

- Trong trang chi tiết ngân hàng, bấm **Xuất Excel** để tải toàn bộ câu hỏi kèm phần, mức độ, nhóm, đáp án, trạng thái và ảnh.
- Bấm **Nhập Excel** để thêm câu từ file `.xlsx` vào ngân hàng đang mở. Ở trang danh sách, bấm **Nhập ngân hàng** để tạo ngân hàng mới; tên và môn lấy từ sheet `Ngân hàng` nếu có.
- File có hai sheet: `Ngân hàng` (Tên ngân hàng, Môn học) và `Câu hỏi` với các cột STT, Phần, Mức độ, Nhóm, Nội dung, Đáp án A–D, Ý a–d, Đáp án đúng, Đáp án Đ/S, Đáp án ngắn, Đang dùng, Ảnh.
- Chỉ câu hợp lệ được nhập; câu lỗi hiện lý do theo từng dòng. Câu trùng nội dung trong file hoặc đã có trong ngân hàng tự động bỏ qua.
- Cột `Ảnh` dùng đường dẫn `/api/uploads/questions/...`; ảnh không được nhúng trong file Excel.
- File tối đa **5 MB** và **2.000 dòng câu hỏi**. Có thể xuất một ngân hàng bất kỳ, xoá dữ liệu và giữ dòng tiêu đề để làm mẫu.

## 5. Câu hỏi SQL

### 5.1. Luôn đặt câu lệnh trong khối mã

Mở bằng ba dấu backtick kèm `sql`, dán câu lệnh, rồi đóng bằng ba dấu backtick:

````text
```sql
SELECT name
FROM users
WHERE id = $1;
```
````

Khối mã giữ nguyên xuống dòng, thụt lề, dấu backtick và mọi ký tự đặc biệt. Phần hiển thị chỉ là monospace trên nền tối, không có syntax highlighting.

### 5.2. Vì sao không nên để SQL trần

| Trường hợp | Nếu để ngoài khối mã | Cách tránh |
| :--- | :--- | :--- |
| PostgreSQL `$1`, `$2`, `DELIMITER $$` | Bị hiểu là công thức `$...$`, có thể mất chữ | Đặt trong khối mã |
| MySQL dùng backtick cho identifier | Bị hiểu là inline code, mất dấu backtick khi hiển thị | Đặt trong khối mã |
| Dòng bắt đầu `a.id`, `b.name` khi import | Bị nhận thành đáp án A/B | Đặt trong khối mã |
| Dòng bắt đầu `1.` khi import | Có thể bị nhận thành câu hỏi mới | Đặt trong khối mã |
| `*`, `_`, `~~` trong câu lệnh | Có thể bị đổi thành đậm/nghiêng/gạch | Đặt trong khối mã |

Dấu `--` cho chú thích, các toán tử `<`, `>`, `<=`, `>=`, `<>` và dấu `||` không bị hiểu là HTML hay link; rủi ro lớn nhất vẫn là `$` và backtick.

### 5.3. Chọn dạng câu hỏi

- **Phần I** hoặc **Phần II** là phù hợp cho câu hỏi SQL.
- **Không dùng Phần III** cho đáp án là câu lệnh hoặc từ khóa SQL: phần này chỉ nhận 1–4 ký tự số, dấu phẩy hoặc dấu trừ.
- Câu lệnh dài nên nằm trong nội dung câu hỏi. Đáp án/ý nên ngắn vì ô nhập chỉ một dòng; có thể hỏi “truy vấn trả về gì”, “điều kiện nào đúng” hoặc “kết quả nào là đúng”.
- Bảng kết quả truy vấn có thể trình bày bằng bảng Markdown trong nội dung câu hỏi.

### 5.4. Nhập từ Word/Text

- Nên dán từ file `.txt` hoặc `.sql`, hoặc gõ trực tiếp trong ô nội dung.
- Word có thể tự đổi nháy thẳng `'` thành nháy cong `’ “ ”` và làm mất thụt lề; các lỗi này không được tự sửa khi import.
- Bước đọc Word không chuyển định dạng; phải tự gõ ba dấu backtick và chữ `sql` trong file.
- Xem cột **Xem trước** để kiểm tra dấu nháy, backtick và thụt lề trước khi thêm câu.

### 5.5. Mẫu câu hỏi SQL

````text
Câu 1: Cho bảng users(id, name). Truy vấn sau trả về gì?

```sql
SELECT name
FROM users
WHERE id = $1;
```

A. Tên của người dùng có id = 1
B. Toàn bộ bảng users
C. Danh sách id
D. Không trả về gì
Đáp án đúng: A
Điểm: 1
````

Trong mẫu trên, `$1` nằm trong khối mã nên được giữ nguyên, không bị hiểu là công thức.

## 6. Giới hạn dữ liệu cần biết

| Trường | Giới hạn |
| :--- | :--- |
| Nội dung câu hỏi | 2.000 ký tự |
| Mỗi đáp án Phần I | 500 ký tự |
| Mỗi ý Phần II | 1.000 ký tự |
| Đáp án Phần III | 1–4 ký tự |
| Điểm một câu | Lớn hơn 0, tối đa 100 |
| Thời lượng làm bài | 1–300 phút |
| Số lượt làm tối đa | 0–100 (`0` = không giới hạn) |
| Ảnh minh họa | JPG/PNG/WebP, tối đa 8 MB |

## 7. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
| :--- | :--- |
| Không nhận diện được câu hỏi | Kiểm tra có dòng `Câu N:` (hoặc `N.`) và đúng dòng `Phần I/II/III`; dùng nút **Mẫu** để lấy cấu trúc chuẩn |
| Báo thiếu đáp án đúng Phần I | Thêm `Đáp án đúng: A/B/C/D` và kiểm tra chỉ có 4 đáp án A–D |
| Báo sai dòng Đáp án Phần II | Cần đúng 4 giá trị, ví dụ `Đáp án: Đ, S, Đ, S` |
| Báo đáp án ngắn không hợp lệ | Chỉ 1–4 ký tự, gồm chữ số và tối đa một dấu phẩy, có thể bắt đầu bằng `-` |
| Bảng hiện thành văn bản | Thiếu dòng phân cách, sai số cột hoặc thiếu dấu `\|` ở đầu/cuối dòng |
| Công thức hiện thành chữ | Thiếu cặp `$...$`, `\(...\)`, `$$...$$` hoặc `\[...\]` |
| Mất định dạng sau khi nhập Word | Gõ trực tiếp ký hiệu Markdown trong file Word; Word không tự chuyển định dạng |
| Không sửa được câu hỏi | Đang có học sinh làm bài; chỉ sửa được cấu hình đề, câu hỏi bị khóa |

## 8. Ví dụ tổng hợp

````text
Phần I: Trắc nghiệm
Câu 1: Cho hàm số $y=x^2$.
Đạo hàm của hàm số là:

A. $y'=x$
B. $y'=2x$
C. $y'=x^2$
D. $y'=2$
Đáp án đúng: B
Điểm: 0,5

Câu 2: Đọc bảng sau và chọn kết luận đúng.

| Giá trị | Kết quả |
| :--- | ---: |
| $x=1$ | **1** |
| $x=2$ | 4 |

A. Kết quả tăng theo $x$
B. Kết quả không đổi
C. Kết quả giảm
D. Không xác định
Đáp án đúng: A
Điểm: 1

Phần II: Đúng/Sai
Câu 3: Cho đoạn mã sau:

```js
const a = 1;
```

a) `const` dùng để khai báo biến.
b) Giá trị của `a` là 1.
c) Đoạn mã chạy được trong JavaScript.
d) `const` cho phép gán lại giá trị.
Đáp án: Đ, Đ, Đ, S
Điểm: 1

Phần III: Trả lời ngắn
Câu 4: Nghiệm dương của phương trình $x^2=4$ là bao nhiêu?
Đáp án: 2
Điểm: 1
````

Sau khi nhập, xem cột **Xem trước** để chắc chắn bảng, công thức và khối mã hiển thị đúng trước khi bấm thêm câu hỏi.
