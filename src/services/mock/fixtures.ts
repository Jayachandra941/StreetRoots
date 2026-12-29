import type { Member, NeighborhoodData, Profile } from '@/types/domain';

const images = {
  street: require('../../../assets/images/lane-after.jpg'),
  sapling: require('../../../assets/images/park-after.jpg'),
  volunteers: require('../../../assets/images/volunteers.jpg'),
  seedling: require('../../../assets/images/seedling.jpg'),
};

const ananya: Member = {
  id: 'ananya',
  name: 'Ananya Rao',
  avatar: require('../../../assets/images/ananya.jpg'),
};
const meera: Member = {
  id: 'meera',
  name: 'Meera Shah',
  avatar: require('../../../assets/images/meera.jpg'),
};
const vikram: Member = {
  id: 'vikram',
  name: 'Vikram Nair',
  avatar: require('../../../assets/images/vikram.jpg'),
};
const profile: Profile = {
  id: 'arjun',
  name: 'Arjun Menon',
  avatar: require('../../../assets/images/arjun.jpg'),
  home: 'Indiranagar, Bengaluru',
  bio: 'Weekend gardener, lake walker and part of the 12th Main cleanup crew.',
  trees: 18,
  wasteKg: 42,
  hours: 36,
};

// Fictional people, places of activity, relative times and impact. No live location.
export const fixtures: NeighborhoodData = {
  profile,
  areas: [
    { id: 'indiranagar', name: 'Indiranagar', city: 'Bengaluru', trees: 128, wasteKg: 342 },
    { id: 'ulsoor', name: 'Ulsoor', city: 'Bengaluru', trees: 96, wasteKg: 284 },
    { id: 'domlur', name: 'Domlur', city: 'Bengaluru', trees: 72, wasteKg: 156 },
  ],
  activities: [
    {
      id: '12th-main',
      author: ananya,
      category: 'Cleanup',
      areaId: 'indiranagar',
      place: '12th Main, Indiranagar',
      time: '2h ago',
      description: 'A fresh start for 12th Main! Six of us cleared 8 bags of litter before breakfast.',
      before: require('../../../assets/images/lane-before.jpg'),
      after: images.street,
      likes: 48,
      comments: [
        {
          id: 'c1',
          author: vikram,
          time: '1h ago',
          body: 'Walked here on my way to work. What a difference!',
        },
        { id: 'c2', author: meera, time: '35m ago', body: 'Count me in for the next one.' },
        { id: 'c3', author: ananya, time: '20m ago', body: 'We’ll meet at the same corner on Sunday.' },
      ],
    },
    {
      id: 'neem',
      author: meera,
      category: 'Planting',
      areaId: 'indiranagar',
      place: 'Defence Colony Park',
      time: '4h ago',
      description:
        'Three new neem saplings along our walking path. The morning walkers are taking turns watering them.',
      before: require('../../../assets/images/park-before.jpg'),
      after: images.sapling,
      likes: 32,
      comments: [
        { id: 'c4', author: profile, time: '3h ago', body: 'I can cover the Monday watering shift.' },
      ],
    },
    {
      id: 'lake',
      author: profile,
      category: 'Cleanup',
      areaId: 'ulsoor',
      place: 'Ulsoor Lake',
      time: '1d ago',
      description:
        'Our lake crew spent Saturday sorting plastic along the shore. Thanks to everyone who brought gloves!',
      after: images.volunteers,
      likes: 27,
      comments: [{ id: 'c5', author: ananya, time: '1d ago', body: 'See you again next weekend!' }],
    },
    {
      id: 'garden',
      author: vikram,
      category: 'Gardening',
      areaId: 'domlur',
      place: 'Domlur Layout',
      time: '2d ago',
      description:
        'Our community nursery has its first seedlings. We’ll be sharing them with neighbors this weekend.',
      after: images.seedling,
      likes: 16,
      comments: [],
    },
  ],
  events: [
    {
      id: 'sunday-sweep',
      title: 'Sunday street sweep',
      areaId: 'indiranagar',
      groupId: 'clean-streets',
      when: 'Sun · 7:30 – 9:00 am',
      place: '12th Main, outside the park',
      category: 'Cleanup',
      photo: images.street,
      description:
        'Meet by the park gate for a short cleanup along the side streets. Bring reusable gloves and a water bottle. The crew will supply bags and litter pickers.',
    },
    {
      id: 'lake-walk',
      title: 'Lakeside cleanup walk',
      areaId: 'ulsoor',
      groupId: 'lake-friends',
      when: 'Sat · 8:00 – 10:00 am',
      place: 'Ulsoor Lake, main entrance',
      category: 'Cleanup',
      photo: images.volunteers,
      description:
        'Walk the lakeside path with the neighborhood crew and sort the litter we collect. Meet beside the entrance kiosk.',
    },
    {
      id: 'planting-day',
      title: 'Native tree planting',
      areaId: 'domlur',
      groupId: 'growers',
      when: 'Sun · 9:00 – 11:00 am',
      place: 'Domlur community garden',
      category: 'Planting',
      photo: images.seedling,
      description:
        'Help move native saplings from the nursery to their new homes. Join the garden team for a planting demonstration and a cup of chai.',
    },
  ],
  groups: [
    {
      id: 'clean-streets',
      name: 'Indiranagar Clean Crew',
      areaId: 'indiranagar',
      photo: images.street,
      members: 248,
      description: 'Neighbors who care for the lanes around 12th Main, one Sunday at a time.',
      messages: [
        {
          id: 'm1',
          author: ananya,
          time: '8:10 am',
          body: 'We’ve got bags and litter pickers for Sunday. Can anyone bring extra gloves?',
        },
        {
          id: 'm2',
          author: profile,
          time: '8:16 am',
          body: 'I have four spare pairs. I’ll bring them along.',
        },
        {
          id: 'm3',
          author: meera,
          time: '8:22 am',
          body: 'Thanks, Arjun! See you at the park gate at 7:30.',
        },
      ],
    },
    {
      id: 'lake-friends',
      name: 'Friends of Ulsoor Lake',
      areaId: 'ulsoor',
      photo: images.volunteers,
      members: 164,
      description: 'A walking group keeping the lake path clean and welcoming.',
      messages: [
        { id: 'm4', author: vikram, time: '9:05 am', body: 'Which entrance are we using this weekend?' },
        {
          id: 'm5',
          author: meera,
          time: '9:12 am',
          body: 'The main gate beside the kiosk. I’ll bring sorting bags.',
        },
      ],
    },
    {
      id: 'growers',
      name: 'Domlur Green Thumbs',
      areaId: 'domlur',
      photo: images.sapling,
      members: 82,
      description: 'A community of local gardeners sharing plants and growing native trees.',
      messages: [
        {
          id: 'm6',
          author: vikram,
          time: '6:34 pm',
          body: 'Our neem saplings are ready! We have a few spots left on the watering rota.',
        },
      ],
    },
  ],
};
