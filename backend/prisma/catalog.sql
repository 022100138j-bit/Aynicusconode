INSERT INTO categories(id,kind,name,slug,image,sort_order) VALUES
(1,'event','Música y conciertos','musica-conciertos','assets/images/music.jpg',1),
(2,'event','Cultura y tradiciones','cultura-tradiciones','assets/images/culture.jpg',2),
(3,'event','Ferias y gastronomía','ferias-gastronomia','assets/images/food.jpg',3),
(4,'event','Deportes y recreación','deportes-recreacion','assets/images/sport.jpg',4),
(5,'event','Talleres y comunidad','talleres-comunidad','assets/images/workshop.jpg',5),
(6,'service','Decoración y ambientación','decoracion-ambientacion','assets/images/service.jpg',1),
(7,'service','Mobiliario y montaje','mobiliario-montaje','assets/images/service.jpg',2),
(8,'service','Organización y coordinación','organizacion-coordinacion','assets/images/service.jpg',3)
ON DUPLICATE KEY UPDATE id=id;
INSERT INTO subcategories(category_id,name,slug,sort_order) VALUES
(1,'Andina y folclórica','andina-folclorica',1),(1,'Rock y pop','rock-pop',2),(1,'Cumbia y tropical','cumbia-tropical',3),(1,'Urbana y electrónica','urbana-electronica',4),(1,'Clásica y otros géneros','clasica-otros',5),
(2,'Festividades y fiestas patronales','festividades-patronales',1),(2,'Teatro y danza','teatro-danza',2),(2,'Cine y exposiciones','cine-exposiciones',3),
(3,'Gastronomía','gastronomia',1),(3,'Artesanía y emprendimiento','artesania-emprendimiento',2),(3,'Libros','libros',3),
(4,'Carreras y caminatas','carreras-caminatas',1),(4,'Campeonatos','campeonatos',2),(4,'Actividades recreativas','actividades-recreativas',3),
(5,'Cursos y talleres','cursos-talleres',1),(5,'Conferencias','conferencias',2),(5,'Actividades comunitarias','actividades-comunitarias',3),
(6,'Decoración integral','decoracion-integral',1),(6,'Globos y fondos','globos-fondos',2),(6,'Flores y centros de mesa','flores-centros-mesa',3),
(7,'Mesas y sillas','mesas-sillas',1),(7,'Toldos y estructuras','toldos-estructuras',2),(7,'Menaje y accesorios','menaje-accesorios',3),
(8,'Organización integral','organizacion-integral',1),(8,'Coordinación del día','coordinacion-dia',2)
ON DUPLICATE KEY UPDATE id=id;
INSERT INTO occasions(name) VALUES('Cumpleaños'),('Quinceañeros'),('Bodas'),('Baby shower y bautizos'),('Corporativos') ON DUPLICATE KEY UPDATE id=id;
