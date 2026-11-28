ARG BASE_IMAGE=node:18-bookworm-slim
FROM ${BASE_IMAGE}

ARG DEBIAN_FRONTEND=noninteractive \
    EXCLUDE_DB=false

ENV DB_USER=majesticflame \
    DB_PASSWORD='' \
    DB_HOST='localhost' \
    DB_DATABASE=ccio \
    DB_PORT=3306 \
    DB_TYPE='mysql' \
    SUBSCRIPTION_ID=sub_XXXXXXXXXXXX \
    PLUGIN_KEYS='{}' \
    SSL_ENABLED='false' \
    SSL_COUNTRY='CA' \
    SSL_STATE='BC' \
    SSL_LOCATION='Vancouver' \
    SSL_ORGANIZATION='DJZ Vision' \
    SSL_ORGANIZATION_UNIT='IT Department' \
    SSL_COMMON_NAME='nvr.ninja' \
    DB_DISABLE_INCLUDED=$EXCLUDE_DB

WORKDIR /opt/djz-vision
COPY . ./

RUN apt-get update -y
RUN apt-get upgrade -y

RUN apt-get install -y \
        wget \
        curl \
        net-tools \
        software-properties-common \
        build-essential \
        git \
        python3 \
        sudo \
        pkg-config \
        apt-utils \
        yasm \
        bzip2 \
        coreutils \
        procps \
        gnutls-bin \
        nasm \
        tar \
        make \
        g++ \
        gcc \
        tar

RUN sh /opt/djz-vision/Docker/install_ffmpeg.sh
RUN sh /opt/djz-vision/Docker/install_mariadb.sh
RUN sh /opt/djz-vision/Docker/install_nodejs.sh

RUN chmod 777 /opt/djz-vision
RUN chmod -R 777 /opt/djz-vision/plugins
RUN chmod -f +x /opt/djz-vision/Docker/init.sh

RUN sed -i -e 's/\r//g' /opt/djz-vision/Docker/init.sh

RUN apt-get update -y --fix-missing
RUN apt-get upgrade -y

VOLUME ["/opt/djz-vision/videos"]
VOLUME ["/opt/djz-vision/libs/customAutoLoad"]
VOLUME ["/config"]

EXPOSE 8080 443 21 25

ENTRYPOINT ["/opt/djz-vision/Docker/init.sh"]

CMD [ "pm2-docker", "/opt/djz-vision/Docker/pm2.yml" ]
