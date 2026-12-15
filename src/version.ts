export type ChangeCategory = 'feature' | 'improvement' | 'fix';

export interface ChangeDetail {
  type: ChangeCategory;
  title: string;
  description?: string;
}

export interface VersionInfo {
  version: string;
  releaseDate: string;
  tagline?: string;
  minSupportedVersion?: string;
  changelog: {
    title: string;
    items: string[];
  }[];
  changes?: ChangeDetail[];
  critical?: boolean;
}

// Versi aplikasi yang sedang berjalan di klien ini
export const CURRENT_APP_VERSION = '1.3.0';
export const CURRENT_RELEASE_DATE = '15 Desember 2026';

// Konfigurasi changelog bawaan untuk rilis saat ini dan sebelumnya
export const APP_CHANGELOG_HISTORY: VersionInfo[] = [
  {
    version: '1.3.0',
    releaseDate: '15 Desember 2026',
    tagline: 'Pengembangan Sistem Tunggakan dan Backup',
    changes: [
      {
        type: 'feature',
        title: 'Penambahan Halaman Tunggakan 3 Bulan',
        description: 'Deteksi otomatis peminjam yang tidak melakukan pembayaran selama 3 bulan berturut-turut dengan ringkasan keuangan tunggakan dan tombol pemulihan.'
      },
      {
        type: 'feature',
        title: 'Pemisahan Data Peminjam Aktif, Tunggakan, dan Lunas',
        description: 'Pemisahan perhitungan dashboard dan laporan keuangan antara portofolio peminjam aktif, tunggakan 3 bulan, dan pinjaman lunas tanpa menghapus histori.'
      },
      {
        type: 'improvement',
        title: 'Perbaikan Tampilan Kartu Peminjam',
        description: 'Menampilkan nominal pinjaman pokok dan sisa tagihan secara jelas pada kartu peminjam tanpa mencampurkan saldo tabungan.'
      },
      {
        type: 'improvement',
        title: 'Pembaruan Sistem Backup, Restore & Validasi Integritas',
        description: 'Backup v4 mencakup status peminjam, riwayat status pinjaman, data tunggakan 3 bulan, pembayaran, tabungan, dan pengaturan, dengan pratinjau validasi sebelum restore serta migrasi otomatis backup versi lama.'
      }
    ],
    changelog: [
      {
        title: 'Fitur Baru',
        items: [
          'Penambahan halaman Tunggakan 3 Bulan.',
          'Pengelompokan otomatis peminjam berdasarkan status pembayaran.',
          'Pemisahan data peminjam aktif, tunggakan, dan lunas.',
          'Ringkasan total tunggakan yang belum dibayar.',
          'Pemisahan laporan keuangan peminjam aktif dan tunggakan.',
          'Perbaikan tampilan kartu peminjam dengan menampilkan nominal pinjaman pokok, bukan saldo tabungan.'
        ]
      },
      {
        title: 'Peningkatan Sistem',
        items: [
          'Pembaruan sistem backup untuk mencakup seluruh fitur baru.',
          'Pembaruan sistem restore untuk memulihkan seluruh data.',
          'Validasi integritas data setelah proses restore.',
          'Kompatibilitas backup dari versi sebelumnya.',
          'Perlindungan data selama proses pembaruan aplikasi.'
        ]
      }
    ]
  },
  {
    version: '1.2.0',
    releaseDate: '2 November 2026',
    tagline: 'Pengelompokan Pembayaran Hari Ini & Peningkatan Tampilan Peminjam',
    changes: [
      {
        type: 'feature',
        title: 'Pengelompokan Pembayaran Hari Ini',
        description: 'Pemisahan otomatis peminjam Belum Bayar di bagian atas dan Sudah Bayar di bagian bawah berdasarkan transaksi hari ini.'
      },
      {
        type: 'improvement',
        title: 'Tampilan Nama Peminjam Lebih Jelas',
        description: 'Ukuran font nama peminjam diperbesar, tidak terpotong (wrap ke baris berikutnya), serta penghapusan badge pinjaman aktif agar kartu lebih rapi.'
      },
      {
        type: 'improvement',
        title: 'Reorganisasi Navigasi & Setelan di Header',
        description: 'Tombol Setelan dipindahkan ke pojok kanan atas header aplikasi, menjadikan navigasi bawah lebih ringkas dan lapang dengan 5 menu utama.'
      },
      {
        type: 'feature',
        title: 'Halaman What\'s New & Catatan Pembaruan',
        description: 'Halaman log pembaruan lengkap dengan badge kategori perubahan dan notifikasi otomatis saat aplikasi diperbarui.'
      }
    ],
    changelog: [
      {
        title: 'Fitur Baru: Pengelompokan Pembayaran Hari Ini',
        items: [
          'Peminjam yang belum bayar hari ini otomatis dikelompokkan di bagian atas.',
          'Peminjam yang sudah membayar hari ini dikelompokkan di bagian bawah dengan badge hijau.',
          'Input nominal pembayaran di kartu langsung di-reset setelah pembayaran berhasil dicatat.'
        ]
      },
      {
        title: 'Peningkatan UI: Tampilan Nama Peminjam & Navigasi',
        items: [
          'Nama peminjam diperbesar (text-lg font-bold) dan bisa turun ke baris berikutnya tanpa terpotong.',
          'Badge pinjaman aktif dihapus; kartu hanya menampilkan badge Lunas.',
          'Tombol Setelan dipindahkan ke pojok kanan atas header di samping tombol pasang/unduh.'
        ]
      },
      {
        title: 'Fitur Baru: Halaman What\'s New & Update Log',
        items: [
          'Halaman khusus untuk melihat riwayat perubahan setiap versi aplikasi.',
          'Notifikasi pop-up otomatis saat pertama kali membuka aplikasi setelah update.'
        ]
      }
    ]
  },
  {
    version: '1.1.0',
    releaseDate: '17 Oktober 2026',
    tagline: 'Sistem Pembaruan Otomatis & Penyempurnaan PWA',
    changes: [
      {
        type: 'feature',
        title: 'Sistem Pembaruan Otomatis (Update System)',
        description: 'Pendeteksian versi baru otomatis saat online dan modal notifikasi pembaruan modern.'
      },
      {
        type: 'improvement',
        title: 'Penyempurnaan PWA & Pengaturan',
        description: 'Pemisahan status PWA terpasang vs browser dan pembersihan cache otomatis.'
      }
    ],
    changelog: [
      {
        title: 'Fitur Sistem Pembaruan Otomatis (Update System)',
        items: [
          'Pendeteksian versi baru otomatis saat online & hemat bandwidth.',
          'Modal notifikasi update modern dengan opsi Update Sekarang dan Tunda.',
          'Pembersihan cache aset dan aktivasi Service Worker baru yang aman.',
          'Menu "Tentang Aplikasi & Versi" lengkap dengan tombol Cek Pembaruan manual.',
          'Jaminan 100% data peminjam, pinjaman, dan tabungan tetap aman di IndexedDB/LocalStorage.'
        ]
      },
      {
        title: 'Penyempurnaan PWA & Pengaturan',
        items: [
          'Status PWA terpasang vs browser web dengan panduan instalasi lengkap.',
          'Pemisahan header cache Vercel agar file versi selalu segar dan tidak terjebak cache.'
        ]
      }
    ]
  },
  {
    version: '1.0.0',
    releaseDate: '10 Oktober 2026',
    tagline: 'Rilis Perdana DanaNote',
    changes: [
      {
        type: 'feature',
        title: 'Rilis Perdana DanaNote',
        description: 'Pencatatan pinjaman, bunga bunga dinamis, tabungan peminjam, dan cetak kuitansi.'
      }
    ],
    changelog: [
      {
        title: 'Rilis Perdana DanaNote',
        items: [
          'Pencatatan pinjaman, bunga pinjaman manual/default, dan tabungan peminjam.',
          'Penyimpanan offline-first dengan IndexedDB dan LocalStorage sinkron.',
          'Cetak nota angsuran, ekspor/impor cadangan JSON, dan sinkronisasi Supabase opsional.'
        ]
      }
    ]
  }
];

// Helper perbandingan versi semver (misal "1.3.0" vs "1.2.0")
export function compareVersions(v1: string, v2: string): number {
  const clean1 = v1.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const clean2 = v2.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);

  const maxLen = Math.max(clean1.length, clean2.length);
  for (let i = 0; i < maxLen; i++) {
    const num1 = clean1[i] || 0;
    const num2 = clean2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

export function isNewerVersion(remoteVersion: string, currentVersion: string = CURRENT_APP_VERSION): boolean {
  return compareVersions(remoteVersion, currentVersion) > 0;
}
