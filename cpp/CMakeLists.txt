cmake_minimum_required(VERSION 3.15)
project(tandm-cpp-backend VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Find required packages
find_package(PkgConfig REQUIRED)
find_package(OpenSSL REQUIRED)
find_package(ZLIB REQUIRED)

# Optional packages for media processing
find_package(OpenCV QUIET)
find_package(PkgConfig REQUIRED)
pkg_check_modules(FFMPEG QUIET libavcodec libavformat libavutil libswscale)

# Include directories
include_directories(include)

# Source files
set(SOURCES
    src/crypto.cpp
    src/compression.cpp
    src/media_processor.cpp
    src/go_bindings.cpp
)

# Create shared library
add_library(tandm-cpp SHARED ${SOURCES})

# Link libraries
target_link_libraries(tandm-cpp 
    PRIVATE 
    OpenSSL::SSL 
    OpenSSL::Crypto
    ZLIB::ZLIB
)

# Add media processing if available
if(OpenCV_FOUND)
    target_link_libraries(tandm-cpp PRIVATE ${OpenCV_LIBS})
    target_compile_definitions(tandm-cpp PRIVATE WITH_OPENCV)
endif()

if(FFMPEG_FOUND)
    target_link_libraries(tandm-cpp PRIVATE ${FFMPEG_LIBRARIES})
    target_include_directories(tandm-cpp PRIVATE ${FFMPEG_INCLUDE_DIRS})
    target_compile_definitions(tandm-cpp PRIVATE WITH_FFMPEG)
endif()

# Compiler flags
target_compile_options(tandm-cpp PRIVATE
    -Wall -Wextra -O2 -fPIC
)

# Installation
install(TARGETS tandm-cpp 
    LIBRARY DESTINATION lib
    ARCHIVE DESTINATION lib
)

install(DIRECTORY include/ 
    DESTINATION include/tandm
    FILES_MATCHING PATTERN "*.hpp"
)

# Create pkgconfig file
configure_file(
    "${CMAKE_CURRENT_SOURCE_DIR}/tandm-cpp.pc.in"
    "${CMAKE_CURRENT_BINARY_DIR}/tandm-cpp.pc"
    @ONLY
)

install(FILES "${CMAKE_CURRENT_BINARY_DIR}/tandm-cpp.pc"
    DESTINATION lib/pkgconfig
)