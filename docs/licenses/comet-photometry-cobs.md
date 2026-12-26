# 彗星の眼視光度データ

Credit: [COBS Comet Observation Database](https://www.cobs.si/) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

配布対象は `assets/comet-photometry-cobs.js` です。元データは [COBSのData usage guide](https://cobs.si/help/data_policy/) に従って使用します。この加工データにもCC BY-NC-SA 4.0を適用します。利用範囲は非営利で、再配布時は出典とライセンス、加工の有無を表示してください。二次利用で加工した場合は同じライセンスを適用してください。

COBSの眼視観測からヘール・ボップ（1997年3月24日〜4月20日）、ネオワイズ（2020年7月9日〜8月5日）、紫金山・アトラス（2024年10月11日〜11月7日）を抽出しました。取得日は2026年12月18日です。UTC日ごとに、上限・下限などの記号がなく数値のある眼視光度の中央値を算出しました。3件以上ある日の [日付、中央値、件数] を各回帰28日分同梱します。日をまたぐ場合は連続した観測日同士で補間します。個別の観測行や観測者情報は同梱しません。

We acknowledge with thanks the comet observations from the COBS Comet Observation Database contributed by observers worldwide.

JPL由来の位置・モデル光度と描画用コードは別ファイルです。[彗星の天体暦と加工方法](comet-sources.md)
