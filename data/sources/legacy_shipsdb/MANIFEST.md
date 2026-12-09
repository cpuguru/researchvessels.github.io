# Legacy shipsdb.mdb export manifest

- Exported: 2026-12-08 13:43 (AI-3090 local time, America/Denver, MT)
- Source file: `C:\GrokBot\legacy\shipsdb.mdb` (read-only attribute set), 14,036,992 bytes
- Source SHA-256: `ea31de69cd5c4dc1a8c48958c7a470d907c94e99e5dcd470de569e45cef83cb2`
- Working copy read by the driver: `C:\GrokBot\legacy\work\shipsdb_ro.mdb`, SHA-256 `ea31de69cd5c4dc1a8c48958c7a470d907c94e99e5dcd470de569e45cef83cb2`
- Database format: Jet 4 (Access 2000-2003)
- Tool: 32-bit portable Python 3.15.2 (C:\GrokBot\py32) + pyodbc 5.5.0 + 32-bit ODBC driver "Microsoft Access Driver (*.mdb)" (Windows built-in Jet 4 driver, odbcjt32.dll), connection option ReadOnly=1
- CSV: UTF-8 (no BOM), header row, CRLF line endings, comma separated, RFC 4180 quoting
- JSON: UTF-8, array of objects, one object per row; dates ISO 8601 (YYYY-MM-DD when the time part is midnight, otherwise YYYY-MM-DDTHH:MM:SS); Access Yes/No as true/false; NULL as null
- CSV cannot distinguish NULL from an empty string; JSON keeps that distinction
- Schema types are inferred from the ODBC driver's column description (the SQLColumns metadata call fails on this driver with a UTF-16 decode error)
- No binary/OLE columns were encountered

| Table | Files | Rows exported | Rows in DB (COUNT(*)) | Columns | CSV bytes | CSV SHA-256 | JSON bytes | JSON SHA-256 |
|---|---|---:|---:|---:|---:|---|---:|---|
| Cruise plan FY2002 | Cruise_plan_FY2002.csv / Cruise_plan_FY2002.json | 166 | 166 | 9 | 16,650 | `89e203692f8b0a59aa3de7fb06de61705586b63b9fef27a657e265a66cc18d42` | 43,715 | `0d7116ac873626c9c30534a2d91105ba84501d47cd8d9d80a8d18503b867babc` |
| European | European.csv / European.json | 923 | 923 | 122 committed JSON (127 in the original dump) | 734,952 original CSV | `023e195aaefbec2c15337e7a8b2549b39e3d9b5e29801939619c7de467d4b3ac` original CSV | 3,209,552 committed JSON | `46ffa5998ca85771c4e076565e37afc23b4d54cc8119d276af8ee2a417bb6571` committed JSON |
| HitLog | HitLog.csv / HitLog.json | 490 | 490 | 7 | 66,329 | `a479f95e5ead63f0f2e3daa325c5e91a8d15e920d1964e2c3d8f3498a72062fc` | 127,568 | `9f96c382be58973213ac23636352b3bd4a14374c5e45cc528e92d4a3975cc0c0` |
| jik_sched | jik_sched.csv / jik_sched.json | 0 | 0 | 20 | 163 | `2971b3400a0c24f068aaad3812489f252c6d6caa224aec588f8bd5988b1f853e` | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| NavyGrid | NavyGrid.csv / NavyGrid.json | 81 | 81 | 1 | 436 | `1b94825b290871186fbc6b977351f7c5d03e497e2d415e9eaab908ec0e75d83f` | 2,454 | `07ebfba0ff1429c83230ef9c3885d868e43260356aa8b08d91173fbf23a5a8cc` |
| NODC_Codes | NODC_Codes.csv / NODC_Codes.json | 8,445 | 8,445 | 3 | 191,693 | `41da68523c7a6d2f93bc145023265ebd70306c96e042d6023e43706613f8c900` | 725,939 | `2625b3f4db7aec49c5fc0d64d6efcd06171471acd9066dfabce1191d198eae3c` |
| NODC_Codes_old | NODC_Codes_old.csv / NODC_Codes_old.json | 7,015 | 7,015 | 3 | 138,672 | `ef45bd52e25e60fef45983667ae91add010b350d6250f8773b458b41088422f0` | 578,330 | `b23c84a09e91efbbd9f590034b369076896d614cc913e68a08b698973b2f6449` |
| old_ship_info | old_ship_info.csv / old_ship_info.json | 455 | 455 | 122 | 241,388 | `0ffc1a681d4d4da477736db3a6fe435c18abac9ed0842f072c1bb39f3bdc7524` | 1,491,057 | `ac5ad8609628e98e1a151d4077865b429987da36d4163fffe573dce58e43ecc1` |
| old_Ship_sched | old_Ship_sched.csv / old_Ship_sched.json | 3,746 | 3,746 | 15 | 436,611 | `0c75dd4c77b68bea99f25001c9c55431bac242065eccc7ce4cb9116be105d56c` | 1,454,995 | `73e72345dfdcc5b3249f517febcf5e6486131e616a5835d08f70c4b48b4acc81` |
| Paste Errors | Paste_Errors.csv / Paste_Errors.json | 204 | 204 | 4 | 7,897 | `833c42e8b991118a9fdb1f5f7c8eb5c85b35bef2b68593ac60b20d03b8ff9c3e` | 24,182 | `43827f2e84f0f7a41ed14221b5e2995ff833d14e5ab902262c16fed8b2224110` |
| Permissions | Permissions.csv / Permissions.json | 461 | 461 | 5 | 9,503 | `afb0825e90bef6869ca1c62991a48e0f82753f7f81ff738e57ed61210d4a4534` | 44,507 | `c9f2cfe429f0ac08fa36cdf6b1fca2a53365cb1d2e9a232d3e88a5f8cb9320be` |
| ship_info | ship_info.csv / ship_info.json | 950 | 950 | 131 | 783,998 | `3175191c9dd7ab8c7ddededb9b9b6b86bad16e491e659b4410d90ae1e173f415` | 3,512,543 | `2a20cba07046de0edfcdad6f6d856934eadd750e5fd294e14b87074f77d37c39` |
| ship_sched | ship_sched.csv / ship_sched.json | 25,246 | 25,246 | 20 | 3,800,453 | `fe12e9fbe1cafcada75e2f677f66c2a5ed6ec3c5cb0333a851248088b56e1cd9` | 12,734,553 | `3d8204e4130bd6b70beafbf68290286a01121e3b784e96f9f0afb6a3e881400b` |
| ship_sched_ExportErrors | ship_sched_ExportErrors.csv / ship_sched_ExportErrors.json | 2 | 2 | 3 | 83 | `aab3f63fe406c828c594ea833bc65026d5e1b04db7d578519dceaafec4e7ab15` | 165 | `00bbedfced36c25db1b1e020b49ef51aa1bb5f4a6e8f2695d037559927b4b8f5` |
| shipcsv2$_ImportErrors | shipcsv2__ImportErrors.csv / shipcsv2__ImportErrors.json | 4 | 4 | 3 | 165 | `0d811aa3de3bad5ed49bee95b2f19e515edb9db5f4039238c9272ecc287a8b87` | 343 | `27d0ca8f4768bc50c12aa10759d237cad95a3765ead11079be07bc8accddd512` |
| Swath | Swath.csv / Swath.json | 835 | 835 | 7 | 64,866 | `ee76244639671c1a8acb35e8808c0e8d949b589ed54056f639fd004520820d1b` | 172,232 | `15cb808df50984cd52c2179dbdcf3daf0e5da11cb2b8fbeae3349694f5d32905` |
| tblgeneral | tblgeneral.csv / tblgeneral.json | 649 | 649 | 49 | 254,389 | `2cdc783775d0a74293a4bdf00da92bcb4558108a7a01a4c0b3736b8758508df1` | 859,857 | `d579da87003afa066c1285053caf762465f58c6ac51b680e5984f504e68b5aa9` |
| temp_ship_info | temp_ship_info.csv / temp_ship_info.json | 134 | 134 | 121 | 22,720 | `654408d96c1741819de364b477de547cb335789326cf05ee899e076fd13c664b` | 398,914 | `e120407e52cbdad830d9e7235a50e505ed6e39a326fac10788309c2d0a4da1e8` |
| temp_ship_sched | temp_ship_sched.csv / temp_ship_sched.json | 0 | 0 | 18 | 147 | `18a92355ef0d82aa499ee6f33d142b397ba539f686b8d5753ce23c3d5948d292` | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| temp_web_sched | temp_web_sched.csv / temp_web_sched.json | 13 | 13 | 17 | 2,370 | `b45126778fe39ef6f4fa981dfd14a517279eebf7c8517a5b1a9a1eafc62cee35` | 6,194 | `0231154e05569cfb5e981a62ade57226bf474cebb18d81aed3fefbea5f81caa8` |
| temp_web_sched_confirm | temp_web_sched_confirm.csv / temp_web_sched_confirm.json | 0 | 0 | 17 | 140 | `4728d3f00fdc29cbedcea13f9ff4bccb8f10c5de01d9b7188cdec1a3976c2768` | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| UNOLSRVSched_ImportErrors | UNOLSRVSched_ImportErrors.csv / UNOLSRVSched_ImportErrors.json | 116 | 116 | 3 | 4,363 | `654ba9df2706632047287f40d5b02d46e2fbb72a6386e28b5d733f999d328afc` | 9,917 | `b7ce42e0fc055e08a44ed71b9a0ab3bb48fd3b411f7a019a2b7261c9050fbdb2` |
| UserInfo | UserInfo.csv / UserInfo.json | 5 | 5 | 15 | 1,027 | `e9c7637c8d4c8fee34b9cf2e9b7019a7d4ba98452fba70ab5475acc74684c0ec` | 2,249 | `3f77e3763a002592c238a54997f2a8d3359ae4d1f5ff3cae684bee08e1c6b431` |
| web_sched_confirm | web_sched_confirm.csv / web_sched_confirm.json | 0 | 0 | 17 | 140 | `4728d3f00fdc29cbedcea13f9ff4bccb8f10c5de01d9b7188cdec1a3976c2768` | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |

Saved queries (views) present in the database but not exported (16): AldreteQuery, BonusQuery, Find duplicates for ships, Hal, NODC Code query sorted by Shipname, qryEurOcean, qryShawnSmith, ship_sched Query, ShipID_Query, ships Query, ships Query1, ships1 Query, Ships_new Query, Specific Ship Query sorted by Depdate, Unique Schedules, Unique Ship Specs

Note: `UserInfo` contains a Password column (legacy operator logins). Its values are exported with the table but are not reproduced here.

Note: the committed `European.json.gz` is not the original 127-column dump. contact_email, Contact, Phone, Fax, and Email were removed (122 columns). JSON SHA-256 above is the stripped file. The original CSV hash is kept as a record of the export. Those five columns are not in any committed file. Two Operator_Add3 cells that stored only a telephone number (Livonia, Onnuri) were cleared. Phone numbers remaining in free-text fields were replaced with `[phone removed]`.
