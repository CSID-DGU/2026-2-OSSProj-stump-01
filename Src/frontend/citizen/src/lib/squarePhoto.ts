// 프로필 사진을 가운데 정사각형으로 잘라 작은 JPEG 로 만든다.
// 다시 그려 저장하므로 원본에 든 촬영 위치 같은 정보(EXIF)는 올라가지 않는다.
const SIZE = 512 // 올리는 사진의 한 변(px)

export async function squarePhoto(file: File): Promise<File> {
  const image = await createImageBitmap(file) // 브라우저가 못 읽는 형식이면 여기서 실패한다
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE)
  image.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new Error('사진을 줄이지 못했다')
  return new File([blob], 'profile.jpg', { type: 'image/jpeg' })
}
