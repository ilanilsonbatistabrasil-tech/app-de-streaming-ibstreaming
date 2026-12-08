import type { CatalogCollection } from '@/components/catalog-collections'

export const catalogCollections: CatalogCollection[] = [
  {
    "id": "collection-ed5c0ebc",
    "title": "Network",
    "pinToTop": true,
    "viewMode": "ROWS",
    "showAllTab": true,
    "focusGlowEnabled": true,
    "folders": [
      {
        "id": "folder-a638b0b6",
        "title": "Netflix",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i2-prod.mirror.co.uk/article37596736.ece/ALTERNATES/s1200f/0_netflix-logo-6-1-1.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.88328"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.86751"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "folder-41a7fa1a",
        "title": "Prime Video",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.pinimg.com/1200x/5d/c2/2e/5dc22ee37b53578babcdc83ab0de608f.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.86755"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.86753"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "folder-db0af3d2",
        "title": "HBO Max",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/MT2fZ1Rz/HBO-Max.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.89647"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.89649"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "folder-a56285b5",
        "title": "Paramount+",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/NMq2GRTg/Paramount.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.86762"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.86761"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "folder-6259dae0",
        "title": "Crunchyroll",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQpJgaSPw7wj6Ls0fD7ZJjNhxO9-Ikx_N6HhAsKMbb_Ug&s=10",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "streaming.cru_movie"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "streaming.cru_series"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "folder-9d5b449f",
        "title": "Hulu",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSy5CyuNVaZeNdTU3lxSlUwiZj9iDEuLuDpDduaaQzAqO-rj56_Bhboia2l&s=10",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.88326"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.88327"
          }
        ],
        "focusGifEnabled": true
      }
    ]
  },
  {
    "id": "f08ce9d6-429d-4c75-83f8-1d4d5eae096e",
    "title": "Discover",
    "pinToTop": true,
    "viewMode": "TABBED_GRID",
    "showAllTab": false,
    "focusGlowEnabled": true,
    "folders": [
      {
        "id": "6bb2f5f4-5935-49f9-b8e8-1b5b80799816",
        "title": "Latest Movies",
        "hideTitle": true,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/rF0fsxFQ/latest-movies-thumbnail-2.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.86934"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "960e48e7-39dc-453e-949e-48fc7d2e480c",
        "title": "Latest Shows",
        "hideTitle": true,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/tCZBJWCv/latest-shows-2.jpg",
        "catalogSources": [
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.86710"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "a0bde699-39ca-43a0-8bc9-d0d02348393b",
        "title": "Trending Movies",
        "hideTitle": true,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/gkXgj8kM/trending-movies-2.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.87667"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "23166298-ffde-4b91-86b7-a94039f423d7",
        "title": "Trending Shows",
        "hideTitle": true,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/28b0yh80/trending-shows-2.jpg",
        "catalogSources": [
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.88434"
          }
        ],
        "focusGifEnabled": true
      }
    ]
  },
  {
    "id": "collection-56f657b5",
    "title": "Lists",
    "pinToTop": true,
    "viewMode": "FOLLOW_LAYOUT",
    "showAllTab": true,
    "focusGlowEnabled": true,
    "folders": [
      {
        "id": "744c6c5b-b747-4c2d-b120-6e7dbb5d9977",
        "title": "Collections",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i2-prod.mirror.co.uk/article37596736.ece/ALTERNATES/s1200f/0_netflix-logo-6-1-1.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.131935"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.40409"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "folder-1facfa40",
        "title": "Marvel",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://www.justsaying.asia/wp-content/uploads/2014/08/marvel-logo-wallpaper-20367-hd-wallpapers.jpg",
        "catalogSources": [
          {
            "type": "Marvel",
            "addonId": "com.joaogonp.marveladdon.custom.marvel-mcu",
            "catalogId": "marvel-mcu"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "folder-ba190b70",
        "title": "Star Wars",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.pinimg.com/1200x/2d/c2/0b/2dc20b5dea31a361d676b33908d85244.jpg",
        "catalogSources": [
          {
            "type": "all",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.155432"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "1fc780a0-882d-41cd-b010-4d2f15b4eb5d",
        "title": "X-Men",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.pinimg.com/736x/8a/70/82/8a708285f9ef5301d25268f87baabf83.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.155546"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "50c67fc7-f2c8-4e54-ae77-11f9c8fd5c2e",
        "title": "Lord of the Rings",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/d1bnKfh6/Lordoftherings.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.94304"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "4fefe1d9-b0b3-4e9f-b1e0-09c4badfa7ca",
        "title": "Transformers",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/CLw3Lyhx/Transformers.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.152315"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "ef0349c7-4a56-48b3-8ce3-357fb65ce2e6",
        "title": "X-Man",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://cool4dads.com/wp-content/uploads/2019/05/X-Men-Dark-Phoenix-Movie-Logo-Banner.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.155546"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "838b3a72-4f06-4778-83d5-236b5f8dea67",
        "title": "Indiana Jones",
        "hideTitle": false,
        "tileShape": "LANDSCAPE",
        "coverImageUrl": "https://i.postimg.cc/tCbrtFwS/Indiana-Jo.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.20714"
          }
        ],
        "focusGifEnabled": true
      }
    ]
  },
  {
    "id": "f5d85ab1-70ee-4ea4-9ba3-570006691f49",
    "title": "Genres",
    "pinToTop": true,
    "viewMode": "ROWS",
    "showAllTab": false,
    "focusGlowEnabled": true,
    "folders": [
      {
        "id": "190240d4-244b-41bd-a6f1-fb7599702b9b",
        "title": "Anime",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/tCbCNz53/Anime.jpg",
        "catalogSources": [
          {
            "type": "anime",
            "addonId": "aio-metadata",
            "catalogId": "mal.airing"
          },
          {
            "type": "anime",
            "addonId": "aio-metadata",
            "catalogId": "custom.org_stremio_animecatalogs.anime.anidb_latest_ended"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "5298a672-2283-483e-ac0a-af69793d0457",
        "title": "Bollywood",
        "hideTitle": false,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/CL0Ls4Nt/Bollywood.jpg",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.40873"
          },
          {
            "type": "series",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.8310"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "d4b85073-a792-4696-bf68-e91dff9316ab",
        "title": "Romance",
        "hideTitle": false,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/BnQSdQRx/Romance.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.128262"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "fb1b44f7-441a-4c72-874d-b32b31eab572",
        "title": "Action",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/wTzTQkVw/Action.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.91211"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "1c8f20af-b2fe-4afa-8511-88c0c605a686",
        "title": "Comedy",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/QxqN4WYG/Comedy.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.91223"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "60b0411b-7925-4b34-a453-3685dbb3d8c5",
        "title": "Sci-Fi",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/fR2zZQhY/SCI-FI.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.91220"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "a5e09c6d-41f8-48fb-b409-8920092bc0f4",
        "title": "Crime",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/QxqN4WYZ/Crime.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.3108"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "f953a671-ace5-450d-9c70-6e91a735864f",
        "title": "Thriller",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/FHWrmXQT/Thriller.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.91893"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "19975918-d59a-426d-852a-fa30c2236ec1",
        "title": "Drama",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/HstWZ7vW/Drama.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.91296"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "33467c13-23cc-4f78-92dd-3932598adc33",
        "title": "Horror",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/NjfsWfZs/Horror.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.91215"
          }
        ],
        "focusGifEnabled": true
      },
      {
        "id": "eacfc1c3-282c-4c49-8e07-03c5e7c16558",
        "title": "Mystery",
        "hideTitle": true,
        "tileShape": "POSTER",
        "coverImageUrl": "https://i.postimg.cc/XY7jT7tZ/Mystery.png",
        "catalogSources": [
          {
            "type": "movie",
            "addonId": "aio-metadata",
            "catalogId": "mdblist.40490"
          }
        ],
        "focusGifEnabled": true
      }
    ]
  }
]
