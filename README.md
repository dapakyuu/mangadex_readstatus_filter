# MangaDex Title Filter

Menyaring judul di semua halaman MangaDex yang punya daftar judul: Advanced Search, Recently Added, Latest Updates, grup, author, tag, MDList, Library, Updates, Reading History, related, sampai beranda. Tersedia sebagai ekstensi Chrome/Edge dan sebagai userscript. Filternya sama; pasang salah satu saja.

## Pasang

Kedua berkasnya ada di [rilis terbaru](https://github.com/dapakyuu/mangadex_readstatus_filter/releases/latest).

**Ekstensi (Chrome/Edge 111+):** unduh `…-extension.zip` dan ekstrak. Buka `chrome://extensions`, aktifkan **Developer mode**, klik **Load unpacked**, lalu pilih folder hasil ekstrak.

**Userscript (Tampermonkey):** klik berkas `….user.js` di rilis, lalu **Install**. Kalau sudah memakai versi 1.0, buka script lama di Tampermonkey dan ganti seluruh isinya dengan isi berkas itu, supaya akun yang sudah diisi ikut terpakai.

Kalau memakai ekstensi, matikan script 1.0 di Tampermonkey supaya judul tidak disaring dua kali.

## Pakai

Hasil langsung berubah tanpa tombol Apply, dan filter tetap berlaku saat pindah halaman.

- Klik pilihan sekali untuk mewajibkan, dua kali untuk mengecualikan, tiga kali untuk membatalkan.
- **Status baca:** bisa lebih dari satu, misalnya Not Added dan Plan to Read.
- **Genre dan tag:** 77 tag MangaDex, dengan mode **Semua tag** atau **Salah satu**. Angkanya adalah jumlah judul di halaman ini.
- **Lainnya:** rating konten, status terbit, demografi, bahasa asal, dan pencarian judul (termasuk judul alternatif).
- **Tampilan:** jeda filter, redupkan alih-alih sembunyikan, dan label status baca di sampul.
- Kalau tidak ada yang cocok di satu halaman, **Cari di halaman berikutnya** membuka sampai 10 halaman berikutnya.

## Panel

- **Ekstensi, menempel (bawaan):** klik ikon ekstensi. Jumlah judul yang cocok tampil di ikon. Popup ini milik browser, jadi tidak bisa digeser atau diubah ukurannya.
- **Ekstensi, dilepas:** klik **Lepas** di popup. Panel melayang di halaman, dan ikon ekstensi menjadi tombol buka/kecilkan. Klik **Tempel** untuk mengembalikannya. Di Chrome sebelum versi 127, popup tidak terbuka sendiri setelah ditempel; klik ikonnya.
- **Userscript:** klik tombol **Filter** di kanan bawah halaman. Panelnya selalu melayang.
- **Panel melayang:** geser lewat bagian judulnya, ubah ukuran dari tepi atau sudut mana pun, dan kecilkan menjadi tombol dengan tanda minus atau Esc. Tombol kecilnya juga bisa digeser. Posisi dan ukuran diingat; mengembalikannya ada di bagian **Tampilan**.

## Data dan akun

- Filter genre dan filter lain selain status baca tidak membuat permintaan API. Datanya dibaca dari kartu judul dan dari respons yang memang sudah diminta situs.
- Status baca adalah data akun, jadi tetap butuh API: satu permintaan, disimpan 10 menit. Cukup login di mangadex.org. Kalau tidak login di situs, isi personal API client di bagian **Akun**.
- Token, client secret, dan password (hanya kalau **Simpan password** dicentang) disimpan tanpa enkripsi di penyimpanan ekstensi/Tampermonkey, dan hanya dikirim ke `auth.mangadex.org` dan `api.mangadex.org`.
- Judul yang datanya tidak diketahui tidak disembunyikan. Jumlahnya ditulis di panel.

## Mengubah kode

Kode utama ada di `extension/`. Setelah mengubahnya, jalankan `node build.mjs` untuk membuat ulang userscript.

Rilis baru: naikkan versi di `extension/manifest.json` dan `userscript/header.txt`, jalankan `node build.mjs`, lalu push tag seperti `v2.2`.
