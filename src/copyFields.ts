export const copyLabels = {
  purchasedOn: ["Сатып алған күн", "Дата покупки"],
  purchasePlace: ["Сатып алған жер", "Место покупки"],
  purchasePrice: ["Бағасы", "Стоимость"],
  currency: ["Валюта", "Валюта"],
  binding: ["Мұқаба түрі", "Переплёт"],
  dimensions: ["Өлшемдері", "Габариты"],
  condition: ["Кітаптың күйі", "Состояние экземпляра"],
  giftedBy: ["Кім сыйлады", "Кто подарил"],
  inscription: ["Қолтаңба", "Автограф"],
} satisfies Record<string, [string, string]>;
export const copyKeys = Object.keys(copyLabels) as (keyof typeof copyLabels)[];
