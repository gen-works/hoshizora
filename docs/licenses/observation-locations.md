# 観測地点の出典と利用条件

照合・標高取得日 2026年12月11日。座標は都市や集落の代表点です。取得した標高は参考情報で、天体描画では全地点で観測者の標高を0 mとします。南極点の標高は基地付近の概算です。

- 海外の16地点は [GeoNames](https://www.geonames.org/) の [配布データ](https://download.geonames.org/export/dump/) から該当IDを抽出し、日本語名と地域分類を付与しました。GeoNames © GeoNames、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。標高には配布表の `elevation` 欄を使用し、空欄は未取得です。別欄のDEM値は標高として採用していません。地点名にLakeが含まれるテカポは、地物コード `P.PPL` の集落です。
- GeoNamesの使用版は取得日のファイルと次のSHA-256で特定します。各地点の行更新日は表に記載しています。
  - [cities500.zip](https://download.geonames.org/export/dump/cities500.zip) `0ba5b3422be6d918327cd12d517acff2b224ddde0157fa6f5f8a4226522e24d9`
  - [NZ.zip](https://download.geonames.org/export/dump/NZ.zip) `ac6b4bca198750b735967648c5fb1faa875cb3c16d4d6373e3586def636d1e27`
- 日本の5地点は既存の座標を維持し、各座標で開発時に [国土地理院の標高API](https://maps.gsi.go.jp/development/elevation_s.html) を照会しました。出典 国土地理院。 [国土地理院コンテンツ利用規約](https://www.gsi.go.jp/LAW/2930-index.html)
- 世界の現地時刻はブラウザのIntlが参照する [IANA Time Zone Database](https://www.iana.org/time-zones) に基づきます。端末・ブラウザの収録版により歴史的・将来の規則が異なることがあります。位置データの取得先へ実行時に通信しません。

| 地点 | 緯度 | 経度 | 参考標高 m | IANA TZ | 出典 | 備考 |
| --- | ---: | ---: | ---: | --- | --- | --- |
| 東京 | 35.68944000 | 139.69167000 | 41.1 | Asia/Tokyo | [座標](https://maps.gsi.go.jp/)・[標高](https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=139.69167000&lat=35.68944000&outtype=JSON) | 1m（レーザ） |
| 那覇 | 26.21222222 | 127.67888889 | 3.8 | Asia/Tokyo | [座標](https://www.city.naha.okinawa.jp/_res/projects/default_project/_page_/001/003/926/nsy2011.pdf)・[標高](https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=127.67888889&lat=26.21222222&outtype=JSON) | 1m（レーザ） |
| 札幌 | 43.06417000 | 141.34694000 | 18.6 | Asia/Tokyo | [座標](https://maps.gsi.go.jp/)・[標高](https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=141.34694000&lat=43.06417000&outtype=JSON) | 5m（レーザ） |
| 大阪 | 34.68639000 | 135.52000000 | 15.5 | Asia/Tokyo | [座標](https://maps.gsi.go.jp/)・[標高](https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=135.52000000&lat=34.68639000&outtype=JSON) | 5m（レーザ） |
| 福岡 | 33.60639000 | 130.41806000 | 4.8 | Asia/Tokyo | [座標](https://maps.gsi.go.jp/)・[標高](https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=130.41806000&lat=33.60639000&outtype=JSON) | 1m（レーザ） |
| ソウル | 37.56600000 | 126.97840000 | 未取得 | Asia/Seoul | [1835848](https://www.geonames.org/1835848) | PPLC、行更新 2024-12-01、elevation欄空（DEM 38 mは不採用） |
| 台北 | 25.05306000 | 121.52639000 | 未取得 | Asia/Taipei | [1668341](https://www.geonames.org/1668341) | PPLC、行更新 2025-02-24、elevation欄空（DEM 5 mは不採用） |
| バンコク | 13.75398000 | 100.50144000 | 未取得 | Asia/Bangkok | [1609350](https://www.geonames.org/1609350) | PPLC、行更新 2024-03-26、elevation欄空（DEM 12 mは不採用） |
| シンガポール | 1.28967000 | 103.85007000 | 未取得 | Asia/Singapore | [1880252](https://www.geonames.org/1880252) | PPLC、行更新 2025-07-23、elevation欄空（DEM 23 mは不採用） |
| シドニー | -33.86785000 | 151.20732000 | 未取得 | Australia/Sydney | [2147714](https://www.geonames.org/2147714) | PPLA、行更新 2026-06-24、elevation欄空（DEM 58 mは不採用） |
| テカポ | -44.00641000 | 170.48033000 | 未取得 | Pacific/Auckland | [2188526](https://www.geonames.org/2188526) | PPL、行更新 2017-12-26、集落（NZ版）、elevation欄空（DEM 710 mは不採用） |
| ロンドン | 51.50853000 | -0.12574000 | 未取得 | Europe/London | [2643743](https://www.geonames.org/2643743) | PPLC、行更新 2026-08-17、elevation欄空（DEM 25 mは不採用） |
| パリ | 48.85341000 | 2.34880000 | 未取得 | Europe/Paris | [2988507](https://www.geonames.org/2988507) | PPLC、行更新 2026-02-23、elevation欄空（DEM 42 mは不採用） |
| レイキャビク | 64.13548000 | -21.89541000 | 未取得 | Atlantic/Reykjavik | [3413829](https://www.geonames.org/3413829) | PPLC、行更新 2025-05-08、elevation欄空（DEM 37 mは不採用） |
| ニューヨーク | 40.71427000 | -74.00597000 | 10 | America/New_York | [5128581](https://www.geonames.org/5128581) | PPL、行更新 2026-03-07 |
| ロサンゼルス | 34.05223000 | -118.24368000 | 89 | America/Los_Angeles | [5368361](https://www.geonames.org/5368361) | PPLA2、行更新 2025-07-22 |
| ホノルル | 21.30694000 | -157.85833000 | 5 | Pacific/Honolulu | [5856195](https://www.geonames.org/5856195) | PPLA、行更新 2026-04-14 |
| サンティアゴ | -33.45694000 | -70.64827000 | 未取得 | America/Santiago | [3871336](https://www.geonames.org/3871336) | PPLC、行更新 2025-06-21、elevation欄空（DEM 556 mは不採用） |
| ウシュアイア | -54.81084000 | -68.31591000 | 未取得 | America/Argentina/Ushuaia | [3833367](https://www.geonames.org/3833367) | PPLA、行更新 2026-04-13、elevation欄空（DEM 6 mは不採用） |
| カイロ | 30.06263000 | 31.24967000 | 未取得 | Africa/Cairo | [360630](https://www.geonames.org/360630) | PPLC、行更新 2026-08-29、elevation欄空（DEM 23 mは不採用） |
| ケープタウン | -33.92584000 | 18.42322000 | 未取得 | Africa/Johannesburg | [3369157](https://www.geonames.org/3369157) | PPLA、行更新 2026-04-14、elevation欄空（DEM 25 mは不採用） |
| 北極点 | 90.00000000 | 0.00000000 | 0 | UTC | サービス定義 | 計算基準は経度0°、便宜上海面 |
| 南極点 | -90.00000000 | 0.00000000 | 2835 | UTC | [NSF](https://www.nsf.gov/od/opp/ail/amundson-scott-south-pole-station) | 南極点の基地付近の概算 |
